-- Orbit Phase 08 — Migration 0002: Core schemas, enums, extensions, and helper triggers
-- Strictly local-first compatible; safe additive migration preserving 0001_phase1_boundary.sql.

create extension if not exists pgcrypto;

-- Private schema holds sensitive credentials never directly exposed through PostgREST.
create schema if not exists orbit_private;
revoke all on schema orbit_private from public;
revoke all on schema orbit_private from anon;
revoke all on schema orbit_private from authenticated;

do $$
begin
  if not exists (select 1 from pg_type where typname = 'orbit_role') then
    create type public.orbit_role as enum ('OWNER', 'ADMIN', 'MEMBER', 'VIEWER');
  end if;
  if not exists (select 1 from pg_type where typname = 'membership_status') then
    create type public.membership_status as enum ('ACTIVE', 'SUSPENDED');
  end if;
end
$$;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- User profile & preferences
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique check (username is null or (char_length(username) between 3 and 39 and username ~ '^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$')),
  display_name text not null default 'Orbit Developer' check (char_length(display_name) between 1 and 80),
  avatar_path text,
  bio text check (bio is null or char_length(bio) <= 300),
  timezone text not null default 'UTC' check (char_length(timezone) between 1 and 64),
  locale text not null default 'en' check (char_length(locale) between 2 and 16),
  account_status text not null default 'ACTIVE' check (account_status in ('ACTIVE', 'DELETION_PENDING', 'SUSPENDED')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

create table if not exists public.user_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  theme text not null default 'dark' check (theme in ('dark', 'light', 'system')),
  byte_unit text not null default 'iec' check (byte_unit in ('iec', 'si')),
  compact_density boolean not null default false,
  cloud_sync_enabled boolean not null default false,
  email_security_alerts boolean not null default true,
  email_product_updates boolean not null default false,
  default_organization_id uuid,
  revision integer not null default 0 check (revision >= 0),
  updated_at timestamptz not null default now()
);

create trigger trg_user_preferences_updated_at
  before update on public.user_preferences
  for each row execute function public.set_updated_at();

create table if not exists public.notification_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  security_in_app boolean not null default true,
  security_email boolean not null default true,
  organization_in_app boolean not null default true,
  organization_email boolean not null default true,
  product_updates_email boolean not null default false,
  updated_at timestamptz not null default now()
);

create trigger trg_notification_preferences_updated_at
  before update on public.notification_preferences
  for each row execute function public.set_updated_at();

create table if not exists public.sync_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  enabled boolean not null default false,
  theme text not null default 'dark' check (theme in ('dark', 'light', 'system')),
  byte_unit text not null default 'iec' check (byte_unit in ('iec', 'si')),
  compact_density boolean not null default false,
  revision integer not null default 0 check (revision >= 0),
  last_device_id uuid,
  updated_at timestamptz not null default now()
);

create trigger trg_sync_preferences_updated_at
  before update on public.sync_preferences
  for each row execute function public.set_updated_at();

-- Automatic profile & defaults initialization on signup (idempotent).
create or replace function orbit_private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_display text;
begin
  v_display := left(coalesce(nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''), split_part(coalesce(new.email, 'developer'), '@', 1), 'Orbit Developer'), 80);

  insert into public.profiles (id, display_name)
  values (new.id, v_display)
  on conflict (id) do nothing;

  insert into public.user_preferences (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  insert into public.notification_preferences (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  insert into public.sync_preferences (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  return new;
end;
$$;

revoke execute on function orbit_private.handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function orbit_private.handle_new_user();
