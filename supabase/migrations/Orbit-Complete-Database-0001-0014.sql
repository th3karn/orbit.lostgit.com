-- Orbit by LostGit Solutions | Consolidated database setup 0001–0014
-- Source: supplied migration scripts (0001–0013 from saved repository copies;
-- attached 0005, 0007, 0008, 0010 and 0012 verified identical; 0014 from upload).
-- For a NEW, dedicated and otherwise empty hosted Supabase project ONLY.
-- Test in disposable Supabase first. No live database execution has been verified.
-- Do not use on an existing Orbit schema or on a shared application database.
-- Prefer normal tracked CLI migrations if using Supabase GitHub auto-deployment.
-- SQL Editor execution does NOT register individual migration history versions.
-- Do not enable/retry automatic deployments until migration history is reconciled.
-- Duplicate 0007 omitted. Local-only test and seed commands are commented at end.
-- All schema changes are in one transaction; original inner BEGIN/COMMIT merged.
-- A failure should roll back the transaction. Do not rerun individual pieces blindly.

begin;

-- Safety guard: reject existing application objects and conflicting auth/storage.
do $orbit_fresh_install$
begin
  if exists (select 1 from pg_namespace where nspname = 'orbit_private')
     or exists (select 1 from pg_tables where schemaname = 'public')
     or exists (
       select 1 from pg_trigger
       where tgrelid = 'auth.users'::regclass
         and tgname = 'on_auth_user_created'
         and not tgisinternal
     )
     or exists (
       select 1 from storage.buckets
       where id in ('user-assets', 'organization-assets', 'account-exports')
     ) then
    raise exception 'Existing application objects detected. Stop and use tracked pending migrations instead.';
  end if;
end;
$orbit_fresh_install$;


-- =============================================================================
-- MIGRATION 0001 | 0001_phase1_boundary.sql
-- =============================================================================

-- Orbit Phase 1 Database Boundary Marker
-- Supabase integration is intentionally disabled during Phase 1 local operation.
-- All local scanning, storage measurement, and CLI features operate offline without database access.
-- Schema migrations for user accounts, workspace metadata, and cloud sync will be introduced in Phase 8.


-- =============================================================================
-- MIGRATION 0002 | 0002_core_schemas_and_profiles.sql
-- =============================================================================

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


-- =============================================================================
-- MIGRATION 0003 | 0003_organizations_and_teams.sql
-- =============================================================================

-- Orbit Phase 08 — Migration 0003: Organizations, Members, Invitations, Teams

create table if not exists public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 80),
  slug text not null unique check (char_length(slug) between 2 and 63 and slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  description text check (description is null or char_length(description) <= 300),
  avatar_path text,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_organizations_updated_at
  before update on public.organizations
  for each row execute function public.set_updated_at();

alter table public.user_preferences
  drop constraint if exists fk_user_preferences_default_org;
alter table public.user_preferences
  add constraint fk_user_preferences_default_org
  foreign key (default_organization_id) references public.organizations(id) on delete set null;

create table if not exists public.organization_members (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.orbit_role not null,
  status public.membership_status not null default 'ACTIVE',
  invited_by uuid references auth.users(id) on delete set null,
  joined_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (organization_id, user_id)
);

create index if not exists idx_org_members_user on public.organization_members(user_id);
create index if not exists idx_org_members_org_role on public.organization_members(organization_id, role, status);

create trigger trg_org_members_updated_at
  before update on public.organization_members
  for each row execute function public.set_updated_at();

create table if not exists public.organization_invitations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  email text not null check (char_length(email) between 3 and 254),
  role public.orbit_role not null check (role <> 'OWNER'),
  token_hash text not null unique check (char_length(token_hash) = 64),
  invited_by uuid not null references auth.users(id) on delete cascade,
  status text not null default 'PENDING' check (status in ('PENDING', 'ACCEPTED', 'REVOKED', 'EXPIRED')),
  expires_at timestamptz not null,
  accepted_by uuid references auth.users(id) on delete set null,
  accepted_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_org_invitations_org on public.organization_invitations(organization_id, status);
create index if not exists idx_org_invitations_email on public.organization_invitations(lower(email), status);

create table if not exists public.teams (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null check (char_length(name) between 2 and 80),
  slug text not null check (char_length(slug) between 2 and 63 and slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  description text check (description is null or char_length(description) <= 300),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, slug)
);

create index if not exists idx_teams_org on public.teams(organization_id);

create trigger trg_teams_updated_at
  before update on public.teams
  for each row execute function public.set_updated_at();

create table if not exists public.team_members (
  team_id uuid not null references public.teams(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'MEMBER' check (role in ('MAINTAINER', 'MEMBER')),
  added_at timestamptz not null default now(),
  primary key (team_id, user_id)
);

create index if not exists idx_team_members_user on public.team_members(user_id);

-- Sole-owner protection trigger (prevents deleting or demoting the last active OWNER).
create or replace function orbit_private.prevent_sole_owner_removal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_remaining_owners integer;
begin
  if (old.role = 'OWNER' and old.status = 'ACTIVE') and
     (tg_op = 'DELETE' or new.role <> 'OWNER' or new.status <> 'ACTIVE') then
    -- Allow cascade deletion when the parent organization itself no longer exists.
    if not exists (select 1 from public.organizations where id = old.organization_id) then
      return coalesce(new, old);
    end if;

    select count(*) into v_remaining_owners
    from public.organization_members
    where organization_id = old.organization_id
      and role = 'OWNER'
      and status = 'ACTIVE'
      and user_id <> old.user_id;

    if v_remaining_owners = 0 then
      raise exception 'Cannot remove, suspend, or demote the sole active organization owner.';
    end if;
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

revoke execute on function orbit_private.prevent_sole_owner_removal() from public, anon, authenticated;

drop trigger if exists trg_prevent_sole_owner_removal on public.organization_members;
create trigger trg_prevent_sole_owner_removal
  before update or delete on public.organization_members
  for each row execute function orbit_private.prevent_sole_owner_removal();


-- =============================================================================
-- MIGRATION 0004 | 0004_devices_workspaces_and_governance.sql
-- =============================================================================

-- Orbit Phase 08 — Migration 0004: Devices, Private Auth/PATs, Workspaces, Projects, Governance

create table if not exists public.devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  device_type text not null check (device_type in ('desktop', 'cli', 'browser')),
  platform text not null check (platform in ('windows', 'macos', 'linux', 'web')),
  app_version text not null check (char_length(app_version) between 1 and 32),
  status text not null default 'ACTIVE' check (status in ('ACTIVE', 'REVOKED')),
  last_seen_at timestamptz not null default now(),
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_devices_user on public.devices(user_id, status);

alter table public.sync_preferences
  drop constraint if exists fk_sync_preferences_device;
alter table public.sync_preferences
  add constraint fk_sync_preferences_device
  foreign key (last_device_id) references public.devices(id) on delete set null;

-- Private tables: NEVER exposed directly to browser or anon roles.
create table if not exists orbit_private.device_authorizations (
  id uuid primary key default gen_random_uuid(),
  user_code_hash text not null unique check (char_length(user_code_hash) = 64),
  device_code_hash text not null unique check (char_length(device_code_hash) = 64),
  user_id uuid references auth.users(id) on delete cascade,
  device_name text not null check (char_length(device_name) between 1 and 80),
  device_type text not null check (device_type in ('desktop', 'cli')),
  status text not null default 'PENDING' check (status in ('PENDING', 'APPROVED', 'DENIED', 'EXPIRED', 'CONSUMED')),
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create table if not exists orbit_private.personal_access_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 2 and 80),
  token_prefix text not null check (char_length(token_prefix) between 8 and 24),
  token_hash text not null unique check (char_length(token_hash) = 64),
  scopes text[] not null check (cardinality(scopes) >= 1),
  expires_at timestamptz not null,
  last_used_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_pats_user on orbit_private.personal_access_tokens(user_id);

-- Public metadata-only view (NO token_hash exposed). Uses security_invoker = true paired with
-- column-level SELECT grant (excluding token_hash) and strict self-only RLS policy in 0005.
create or replace view public.personal_access_tokens_public
with (security_invoker = true) as
select
  id,
  user_id,
  name,
  token_prefix,
  scopes,
  expires_at,
  last_used_at,
  revoked_at,
  created_at
from orbit_private.personal_access_tokens
where user_id = (select auth.uid());

-- Cloud workspace & project metadata foundations (execution remains planned/disabled in Phase 08).
create table if not exists public.workspaces (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  organization_id uuid references public.organizations(id) on delete cascade,
  name text not null check (char_length(name) between 2 and 80),
  slug text not null check (char_length(slug) between 2 and 63 and slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  description text check (description is null or char_length(description) <= 400),
  visibility text not null default 'private' check (visibility in ('private', 'organization')),
  status text not null default 'PLANNED' check (status in ('DRAFT', 'PLANNED', 'ARCHIVED')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_workspaces_owner on public.workspaces(owner_user_id);
create index if not exists idx_workspaces_org on public.workspaces(organization_id);
create unique index if not exists idx_workspaces_owner_slug on public.workspaces(owner_user_id, slug) where organization_id is null;
create unique index if not exists idx_workspaces_org_slug on public.workspaces(organization_id, slug) where organization_id is not null;

create trigger trg_workspaces_updated_at
  before update on public.workspaces
  for each row execute function public.set_updated_at();

create table if not exists public.workspace_members (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.orbit_role not null,
  added_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);

create index if not exists idx_workspace_members_user on public.workspace_members(user_id);

create table if not exists public.cloud_projects (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  organization_id uuid references public.organizations(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 100),
  repository_url text check (repository_url is null or char_length(repository_url) <= 300),
  framework text check (framework is null or char_length(framework) <= 40),
  package_manager text not null default 'unknown' check (package_manager in ('npm', 'pnpm', 'yarn', 'bun', 'unknown')),
  status text not null default 'REGISTERED' check (status in ('REGISTERED', 'ARCHIVED')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_cloud_projects_workspace on public.cloud_projects(workspace_id);
create index if not exists idx_cloud_projects_owner on public.cloud_projects(owner_user_id);

create trigger trg_cloud_projects_updated_at
  before update on public.cloud_projects
  for each row execute function public.set_updated_at();

-- Notifications, append-only audit logs, exports, deletion requests, consents
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  organization_id uuid references public.organizations(id) on delete cascade,
  category text not null check (category in ('security', 'organization', 'workspace', 'system')),
  title text not null check (char_length(title) between 1 and 120),
  body text not null check (char_length(body) between 1 and 1000),
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_notifications_user_unread on public.notifications(user_id, created_at desc) where read_at is null;

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid references auth.users(id) on delete set null,
  organization_id uuid references public.organizations(id) on delete set null,
  event_type text not null check (char_length(event_type) between 2 and 80),
  target_type text not null check (char_length(target_type) between 2 and 60),
  target_id text,
  request_id text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_audit_logs_actor on public.audit_logs(actor_user_id, created_at desc);
create index if not exists idx_audit_logs_org on public.audit_logs(organization_id, created_at desc);

create table if not exists public.account_export_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'PENDING' check (status in ('PENDING', 'PROCESSING', 'READY', 'FAILED', 'EXPIRED')),
  format text not null default 'json' check (format in ('json')),
  include_activity_logs boolean not null default true,
  storage_path text,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_exports_user on public.account_export_requests(user_id, created_at desc);

create trigger trg_account_export_requests_updated_at
  before update on public.account_export_requests
  for each row execute function public.set_updated_at();

create table if not exists public.account_deletion_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'REQUESTED' check (status in ('REQUESTED', 'CANCELLED', 'PROCESSING', 'COMPLETED')),
  reason text check (reason is null or char_length(reason) <= 500),
  scheduled_for timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_deletions_user on public.account_deletion_requests(user_id, created_at desc);

create trigger trg_account_deletion_requests_updated_at
  before update on public.account_deletion_requests
  for each row execute function public.set_updated_at();

create table if not exists public.user_consents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  consent_type text not null check (consent_type in ('terms', 'privacy', 'cloud_sync', 'product_emails')),
  version text not null check (char_length(version) between 1 and 32),
  granted boolean not null,
  granted_at timestamptz not null default now()
);

create index if not exists idx_user_consents_user on public.user_consents(user_id, granted_at desc);


-- =============================================================================
-- MIGRATION 0005 | 0005_rls_and_grants.sql
-- =============================================================================

-- Orbit Phase 08 — Migration 0005: Row Level Security, Atomic RPCs, and Explicit Grants

-- Security-definer membership helpers (locked search_path, fully qualified objects).
create or replace function orbit_private.is_org_member(p_org_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.organization_members m
    where m.organization_id = p_org_id
      and m.user_id = p_user_id
      and m.status = 'ACTIVE'
  );
$$;

create or replace function orbit_private.has_org_role(p_org_id uuid, p_user_id uuid, p_roles public.orbit_role[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.organization_members m
    where m.organization_id = p_org_id
      and m.user_id = p_user_id
      and m.status = 'ACTIVE'
      and m.role = any(p_roles)
  );
$$;

revoke execute on function orbit_private.is_org_member(uuid, uuid) from public, anon;
revoke execute on function orbit_private.has_org_role(uuid, uuid, public.orbit_role[]) from public, anon;
grant usage on schema orbit_private to authenticated;
grant execute on function orbit_private.is_org_member(uuid, uuid) to authenticated;
grant execute on function orbit_private.has_org_role(uuid, uuid, public.orbit_role[]) to authenticated;

-- Atomic organization creation assigning caller as OWNER.
create or replace function public.create_organization_with_owner(
  p_name text,
  p_slug text,
  p_description text default null
)
returns public.organizations
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_org public.organizations;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  insert into public.organizations (name, slug, description, created_by)
  values (trim(p_name), lower(trim(p_slug)), p_description, v_uid)
  returning * into v_org;

  insert into public.organization_members (organization_id, user_id, role, status, invited_by)
  values (v_org.id, v_uid, 'OWNER', 'ACTIVE', v_uid);

  insert into public.audit_logs (actor_user_id, organization_id, event_type, target_type, target_id)
  values (v_uid, v_org.id, 'organization.created', 'organization', v_org.id::text);

  return v_org;
end;
$$;

revoke execute on function public.create_organization_with_owner(text, text, text) from public, anon;
grant execute on function public.create_organization_with_owner(text, text, text) to authenticated;

-- Atomic ownership transfer requiring caller to be an ACTIVE OWNER.
create or replace function public.transfer_organization_ownership(
  p_organization_id uuid,
  p_new_owner_user_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if not orbit_private.has_org_role(p_organization_id, v_uid, array['OWNER']::public.orbit_role[]) then
    raise exception 'Only an active owner may transfer ownership';
  end if;

  if not orbit_private.is_org_member(p_organization_id, p_new_owner_user_id) then
    raise exception 'Target user must be an active member of the organization';
  end if;

  update public.organization_members
  set role = 'OWNER'
  where organization_id = p_organization_id and user_id = p_new_owner_user_id;

  update public.organization_members
  set role = 'ADMIN'
  where organization_id = p_organization_id and user_id = v_uid and user_id <> p_new_owner_user_id;

  insert into public.audit_logs (actor_user_id, organization_id, event_type, target_type, target_id, metadata)
  values (
    v_uid,
    p_organization_id,
    'organization.ownership_transferred',
    'organization',
    p_organization_id::text,
    jsonb_build_object('newOwnerUserId', p_new_owner_user_id)
  );

  return true;
end;
$$;

revoke execute on function public.transfer_organization_ownership(uuid, uuid) from public, anon;
grant execute on function public.transfer_organization_ownership(uuid, uuid) to authenticated;

-- Atomic invitation acceptance checking hash, expiry, and matching authenticated email.
create or replace function public.accept_organization_invitation(p_token_hash text)
returns public.organization_members
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_inv public.organization_invitations;
  v_member public.organization_members;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select lower(email) into v_email from auth.users where id = v_uid;

  select * into v_inv
  from public.organization_invitations
  where token_hash = p_token_hash
    and status = 'PENDING'
  for update;

  if not found then
    raise exception 'Invitation not found or already used';
  end if;

  if v_inv.expires_at <= now() then
    update public.organization_invitations set status = 'EXPIRED' where id = v_inv.id;
    raise exception 'Invitation has expired';
  end if;

  if lower(v_inv.email) <> v_email then
    raise exception 'Invitation email does not match the signed-in account';
  end if;

  insert into public.organization_members (organization_id, user_id, role, status, invited_by)
  values (v_inv.organization_id, v_uid, v_inv.role, 'ACTIVE', v_inv.invited_by)
  on conflict (organization_id, user_id) do update
    set status = 'ACTIVE', role = excluded.role
  returning * into v_member;

  update public.organization_invitations
  set status = 'ACCEPTED', accepted_by = v_uid, accepted_at = now()
  where id = v_inv.id;

  insert into public.audit_logs (actor_user_id, organization_id, event_type, target_type, target_id)
  values (v_uid, v_inv.organization_id, 'organization.invitation_accepted', 'invitation', v_inv.id::text);

  return v_member;
end;
$$;

revoke execute on function public.accept_organization_invitation(text) from public, anon;
grant execute on function public.accept_organization_invitation(text) to authenticated;

-- Enable RLS on ALL application tables (including private schema).
alter table public.profiles enable row level security;
alter table public.user_preferences enable row level security;
alter table public.notification_preferences enable row level security;
alter table public.sync_preferences enable row level security;
alter table public.organizations enable row level security;
alter table public.organization_members enable row level security;
alter table public.organization_invitations enable row level security;
alter table public.teams enable row level security;
alter table public.team_members enable row level security;
alter table public.devices enable row level security;
alter table orbit_private.device_authorizations enable row level security;
alter table orbit_private.personal_access_tokens enable row level security;
alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.cloud_projects enable row level security;
alter table public.notifications enable row level security;
alter table public.audit_logs enable row level security;
alter table public.account_export_requests enable row level security;
alter table public.account_deletion_requests enable row level security;
alter table public.user_consents enable row level security;

-- Explicit minimal grants (no blanket ALL to anon/public).
revoke all on all tables in schema public from anon;
revoke all on all tables in schema orbit_private from public, anon, authenticated;

grant select, insert, update on public.profiles to authenticated;
grant select, insert, update on public.user_preferences to authenticated;
grant select, insert, update on public.notification_preferences to authenticated;
grant select, insert, update on public.sync_preferences to authenticated;
grant select, update, delete on public.organizations to authenticated;
grant select, insert, update, delete on public.organization_members to authenticated;
grant select, insert, update on public.organization_invitations to authenticated;
grant select, insert, update, delete on public.teams to authenticated;
grant select, insert, delete on public.team_members to authenticated;
grant select, insert, update, delete on public.devices to authenticated;
grant select, insert, update, delete on public.workspaces to authenticated;
grant select, insert, update, delete on public.workspace_members to authenticated;
grant select, insert, update, delete on public.cloud_projects to authenticated;
grant select, update on public.notifications to authenticated;
grant select on public.audit_logs to authenticated;
grant select, insert on public.account_export_requests to authenticated;
grant select, insert, update on public.account_deletion_requests to authenticated;
grant select, insert on public.user_consents to authenticated;
grant select on public.personal_access_tokens_public to authenticated;
-- Column-scoped grant omits token_hash so security_invoker view can never leak secret digests.
grant select (id, user_id, name, token_prefix, scopes, expires_at, last_used_at, revoked_at, created_at)
  on orbit_private.personal_access_tokens to authenticated;
create policy pats_select_self_metadata on orbit_private.personal_access_tokens
  for select to authenticated using (user_id = (select auth.uid()));

-- User-owned tables
create policy profiles_select_self on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy profiles_insert_self on public.profiles for insert to authenticated with check (id = (select auth.uid()));
create policy profiles_update_self on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy user_prefs_all_self on public.user_preferences for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy notif_prefs_all_self on public.notification_preferences for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy sync_prefs_all_self on public.sync_preferences for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy devices_all_self on public.devices for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy notifications_select_self on public.notifications for select to authenticated using (user_id = (select auth.uid()));
create policy notifications_update_self on public.notifications for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy exports_select_self on public.account_export_requests for select to authenticated using (user_id = (select auth.uid()));
create policy exports_insert_self on public.account_export_requests for insert to authenticated with check (user_id = (select auth.uid()));
create policy deletions_select_self on public.account_deletion_requests for select to authenticated using (user_id = (select auth.uid()));
create policy deletions_insert_self on public.account_deletion_requests for insert to authenticated with check (user_id = (select auth.uid()));
create policy deletions_update_self on public.account_deletion_requests for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()) and status in ('REQUESTED', 'CANCELLED'));
create policy consents_select_self on public.user_consents for select to authenticated using (user_id = (select auth.uid()));
create policy consents_insert_self on public.user_consents for insert to authenticated with check (user_id = (select auth.uid()));

-- Organizations & memberships
create policy orgs_select_member on public.organizations for select to authenticated using (orbit_private.is_org_member(id, (select auth.uid())));
create policy orgs_update_admin on public.organizations for update to authenticated using (orbit_private.has_org_role(id, (select auth.uid()), array['OWNER','ADMIN']::public.orbit_role[])) with check (orbit_private.has_org_role(id, (select auth.uid()), array['OWNER','ADMIN']::public.orbit_role[]));
create policy orgs_delete_owner on public.organizations for delete to authenticated using (orbit_private.has_org_role(id, (select auth.uid()), array['OWNER']::public.orbit_role[]));

create policy org_members_select on public.organization_members for select to authenticated using (orbit_private.is_org_member(organization_id, (select auth.uid())));
create policy org_members_insert_admin on public.organization_members for insert to authenticated with check (orbit_private.has_org_role(organization_id, (select auth.uid()), array['OWNER','ADMIN']::public.orbit_role[]) and (role <> 'OWNER' or orbit_private.has_org_role(organization_id, (select auth.uid()), array['OWNER']::public.orbit_role[])));
create policy org_members_update_admin on public.organization_members for update to authenticated using (orbit_private.has_org_role(organization_id, (select auth.uid()), array['OWNER','ADMIN']::public.orbit_role[])) with check (orbit_private.has_org_role(organization_id, (select auth.uid()), array['OWNER','ADMIN']::public.orbit_role[]) and (role <> 'OWNER' or orbit_private.has_org_role(organization_id, (select auth.uid()), array['OWNER']::public.orbit_role[])));
create policy org_members_delete_admin_or_self on public.organization_members for delete to authenticated using (user_id = (select auth.uid()) or orbit_private.has_org_role(organization_id, (select auth.uid()), array['OWNER','ADMIN']::public.orbit_role[]));

create policy org_invites_select_admin on public.organization_invitations for select to authenticated using (orbit_private.has_org_role(organization_id, (select auth.uid()), array['OWNER','ADMIN']::public.orbit_role[]));
create policy org_invites_insert_admin on public.organization_invitations for insert to authenticated with check (orbit_private.has_org_role(organization_id, (select auth.uid()), array['OWNER','ADMIN']::public.orbit_role[]) and invited_by = (select auth.uid()));
create policy org_invites_update_admin on public.organization_invitations for update to authenticated using (orbit_private.has_org_role(organization_id, (select auth.uid()), array['OWNER','ADMIN']::public.orbit_role[])) with check (orbit_private.has_org_role(organization_id, (select auth.uid()), array['OWNER','ADMIN']::public.orbit_role[]));

-- Teams
create policy teams_select_member on public.teams for select to authenticated using (orbit_private.is_org_member(organization_id, (select auth.uid())));
create policy teams_write_admin on public.teams for insert to authenticated with check (orbit_private.has_org_role(organization_id, (select auth.uid()), array['OWNER','ADMIN']::public.orbit_role[]) and created_by = (select auth.uid()));
create policy teams_update_admin on public.teams for update to authenticated using (orbit_private.has_org_role(organization_id, (select auth.uid()), array['OWNER','ADMIN']::public.orbit_role[])) with check (orbit_private.has_org_role(organization_id, (select auth.uid()), array['OWNER','ADMIN']::public.orbit_role[]));
create policy teams_delete_admin on public.teams for delete to authenticated using (orbit_private.has_org_role(organization_id, (select auth.uid()), array['OWNER','ADMIN']::public.orbit_role[]));

create policy team_members_select on public.team_members for select to authenticated using (exists (select 1 from public.teams t where t.id = team_id and orbit_private.is_org_member(t.organization_id, (select auth.uid()))));
create policy team_members_insert on public.team_members for insert to authenticated with check (exists (select 1 from public.teams t where t.id = team_id and orbit_private.has_org_role(t.organization_id, (select auth.uid()), array['OWNER','ADMIN']::public.orbit_role[])));
create policy team_members_delete on public.team_members for delete to authenticated using (user_id = (select auth.uid()) or exists (select 1 from public.teams t where t.id = team_id and orbit_private.has_org_role(t.organization_id, (select auth.uid()), array['OWNER','ADMIN']::public.orbit_role[])));

-- Workspaces & cloud projects
create policy workspaces_select on public.workspaces for select to authenticated using (
  owner_user_id = (select auth.uid())
  or (organization_id is not null and visibility = 'organization' and orbit_private.is_org_member(organization_id, (select auth.uid())))
  or exists (select 1 from public.workspace_members wm where wm.workspace_id = id and wm.user_id = (select auth.uid()))
);
create policy workspaces_insert on public.workspaces for insert to authenticated with check (
  owner_user_id = (select auth.uid())
  and (organization_id is null or orbit_private.has_org_role(organization_id, (select auth.uid()), array['OWNER','ADMIN','MEMBER']::public.orbit_role[]))
);
create policy workspaces_update on public.workspaces for update to authenticated using (
  owner_user_id = (select auth.uid())
  or (organization_id is not null and orbit_private.has_org_role(organization_id, (select auth.uid()), array['OWNER','ADMIN']::public.orbit_role[]))
) with check (
  owner_user_id = (select auth.uid())
  or (organization_id is not null and orbit_private.has_org_role(organization_id, (select auth.uid()), array['OWNER','ADMIN']::public.orbit_role[]))
);
create policy workspaces_delete on public.workspaces for delete to authenticated using (
  owner_user_id = (select auth.uid())
  or (organization_id is not null and orbit_private.has_org_role(organization_id, (select auth.uid()), array['OWNER','ADMIN']::public.orbit_role[]))
);

create policy workspace_members_select on public.workspace_members for select to authenticated using (
  user_id = (select auth.uid())
  or exists (select 1 from public.workspaces w where w.id = workspace_id and (w.owner_user_id = (select auth.uid()) or (w.organization_id is not null and orbit_private.is_org_member(w.organization_id, (select auth.uid())))))
);
create policy workspace_members_manage on public.workspace_members for all to authenticated using (
  exists (select 1 from public.workspaces w where w.id = workspace_id and (w.owner_user_id = (select auth.uid()) or (w.organization_id is not null and orbit_private.has_org_role(w.organization_id, (select auth.uid()), array['OWNER','ADMIN']::public.orbit_role[]))))
) with check (
  exists (select 1 from public.workspaces w where w.id = workspace_id and (w.owner_user_id = (select auth.uid()) or (w.organization_id is not null and orbit_private.has_org_role(w.organization_id, (select auth.uid()), array['OWNER','ADMIN']::public.orbit_role[]))))
);

create policy cloud_projects_select on public.cloud_projects for select to authenticated using (
  owner_user_id = (select auth.uid())
  or (organization_id is not null and orbit_private.is_org_member(organization_id, (select auth.uid())))
);
create policy cloud_projects_insert on public.cloud_projects for insert to authenticated with check (
  owner_user_id = (select auth.uid())
  and exists (
    select 1 from public.workspaces w
    where w.id = workspace_id
      and (w.owner_user_id = (select auth.uid()) or (w.organization_id is not null and orbit_private.has_org_role(w.organization_id, (select auth.uid()), array['OWNER','ADMIN','MEMBER']::public.orbit_role[])))
  )
);
create policy cloud_projects_update on public.cloud_projects for update to authenticated using (
  owner_user_id = (select auth.uid())
  or (organization_id is not null and orbit_private.has_org_role(organization_id, (select auth.uid()), array['OWNER','ADMIN']::public.orbit_role[]))
);
create policy cloud_projects_delete on public.cloud_projects for delete to authenticated using (
  owner_user_id = (select auth.uid())
  or (organization_id is not null and orbit_private.has_org_role(organization_id, (select auth.uid()), array['OWNER','ADMIN']::public.orbit_role[]))
);

-- Audit logs: append-only from server/RPC; users read own events, org admins/owners read org events.
create policy audit_logs_select on public.audit_logs for select to authenticated using (
  actor_user_id = (select auth.uid())
  or (organization_id is not null and orbit_private.has_org_role(organization_id, (select auth.uid()), array['OWNER','ADMIN']::public.orbit_role[]))
);


-- =============================================================================
-- MIGRATION 0006 | 0006_storage_buckets_and_policies.sql
-- =============================================================================

-- Orbit Phase 08 — Migration 0006: Private Supabase Storage Buckets & Policies
-- All buckets are private by default with strict size and MIME restrictions.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('user-assets', 'user-assets', false, 2097152, array['image/png', 'image/jpeg', 'image/webp']),
  ('organization-assets', 'organization-assets', false, 2097152, array['image/png', 'image/jpeg', 'image/webp']),
  ('account-exports', 'account-exports', false, 10485760, array['application/json', 'application/zip'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- user-assets: path prefix must equal authenticated user's UUID (<user_id>/...)
create policy user_assets_select on storage.objects for select to authenticated
  using (bucket_id = 'user-assets' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy user_assets_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'user-assets' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy user_assets_update on storage.objects for update to authenticated
  using (bucket_id = 'user-assets' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'user-assets' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy user_assets_delete on storage.objects for delete to authenticated
  using (bucket_id = 'user-assets' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- organization-assets: path prefix must equal organization UUID (<org_id>/...)
create policy org_assets_select on storage.objects for select to authenticated
  using (
    bucket_id = 'organization-assets'
    and (storage.foldername(name))[1] ~* '^[0-9a-f-]{36}$'
    and orbit_private.is_org_member(((storage.foldername(name))[1])::uuid, (select auth.uid()))
  );
create policy org_assets_write on storage.objects for insert to authenticated
  with check (
    bucket_id = 'organization-assets'
    and (storage.foldername(name))[1] ~* '^[0-9a-f-]{36}$'
    and orbit_private.has_org_role(((storage.foldername(name))[1])::uuid, (select auth.uid()), array['OWNER','ADMIN']::public.orbit_role[])
  );
create policy org_assets_delete on storage.objects for delete to authenticated
  using (
    bucket_id = 'organization-assets'
    and (storage.foldername(name))[1] ~* '^[0-9a-f-]{36}$'
    and orbit_private.has_org_role(((storage.foldername(name))[1])::uuid, (select auth.uid()), array['OWNER','ADMIN']::public.orbit_role[])
  );

-- account-exports: users may read only their own export archives; server-side writes use secret key.
create policy account_exports_select on storage.objects for select to authenticated
  using (bucket_id = 'account-exports' and (storage.foldername(name))[1] = (select auth.uid())::text);


-- =============================================================================
-- MIGRATION 0007 | 0007_github_integration.sql
-- =============================================================================

-- Orbit Phase 09 — Migration 0007: GitHub App Integration, Sync Jobs, Webhooks & Analysis
-- Additive migration preserving all Phase 08 tables, grants, and RLS policies.
-- External GitHub IDs use BIGINT to avoid JS precision loss; APIs serialize them as decimal strings.

create table if not exists public.github_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  github_account_id bigint not null,
  github_login text not null check (char_length(github_login) between 1 and 100),
  github_avatar_url text,
  connection_status text not null default 'PENDING' check (
    connection_status in ('PENDING', 'CONNECTED', 'REAUTHORIZATION_REQUIRED', 'SUSPENDED', 'REVOKED', 'DISCONNECTED', 'FAILED')
  ),
  authorized_at timestamptz,
  last_verified_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, github_account_id)
);

create index if not exists idx_gh_connections_user on public.github_connections(user_id, connection_status);
create index if not exists idx_gh_connections_account on public.github_connections(github_account_id);

create trigger trg_gh_connections_updated_at
  before update on public.github_connections
  for each row execute function public.set_updated_at();

create table if not exists public.github_installations (
  id uuid primary key default gen_random_uuid(),
  github_installation_id bigint not null unique,
  account_github_id bigint not null,
  account_login text not null check (char_length(account_login) between 1 and 100),
  account_type text not null check (account_type in ('User', 'Organization')),
  repository_selection text not null check (repository_selection in ('selected', 'all')),
  permissions jsonb not null default '{}'::jsonb,
  status text not null default 'PENDING' check (status in ('PENDING', 'ACTIVE', 'SUSPENDED', 'DELETED')),
  suspended_at timestamptz,
  deleted_at timestamptz,
  last_synced_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_gh_installations_account on public.github_installations(account_github_id);
create index if not exists idx_gh_installations_status on public.github_installations(status);

create trigger trg_gh_installations_updated_at
  before update on public.github_installations
  for each row execute function public.set_updated_at();

create table if not exists public.github_installation_bindings (
  id uuid primary key default gen_random_uuid(),
  installation_id uuid not null references public.github_installations(id) on delete cascade,
  connection_id uuid not null references public.github_connections(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  organization_id uuid references public.organizations(id) on delete cascade,
  verified_at timestamptz not null default now(),
  status text not null default 'ACTIVE' check (status in ('ACTIVE', 'REVOKED')),
  created_at timestamptz not null default now(),
  unique (installation_id, user_id, organization_id)
);

create index if not exists idx_gh_bindings_user on public.github_installation_bindings(user_id, status);
create index if not exists idx_gh_bindings_org on public.github_installation_bindings(organization_id, status);

create table if not exists public.github_repositories (
  id uuid primary key default gen_random_uuid(),
  github_repository_id bigint not null unique,
  installation_id uuid not null references public.github_installations(id) on delete cascade,
  owner_login text not null check (char_length(owner_login) between 1 and 100),
  owner_type text not null check (owner_type in ('User', 'Organization')),
  name text not null check (char_length(name) between 1 and 200),
  full_name text not null check (char_length(full_name) between 3 and 301),
  visibility text not null check (visibility in ('public', 'private')),
  description text,
  default_branch text not null default 'main',
  primary_language text,
  topics text[] not null default '{}',
  html_url text not null,
  provider_size_kb bigint,
  is_archived boolean not null default false,
  is_disabled boolean not null default false,
  is_fork boolean not null default false,
  is_template boolean not null default false,
  pushed_at timestamptz,
  provider_updated_at timestamptz,
  connection_status text not null default 'ACTIVE' check (connection_status in ('ACTIVE', 'REVOKED', 'DELETED', 'TRANSFERRED')),
  etag text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_gh_repos_install on public.github_repositories(installation_id, connection_status);
create index if not exists idx_gh_repos_full_name on public.github_repositories(lower(full_name));

create trigger trg_gh_repositories_updated_at
  before update on public.github_repositories
  for each row execute function public.set_updated_at();

create table if not exists public.github_installation_repositories (
  installation_id uuid not null references public.github_installations(id) on delete cascade,
  repository_id uuid not null references public.github_repositories(id) on delete cascade,
  access_status text not null default 'SELECTED' check (access_status in ('SELECTED', 'REMOVED')),
  updated_at timestamptz not null default now(),
  primary key (installation_id, repository_id)
);

create table if not exists public.github_repository_branches (
  id uuid primary key default gen_random_uuid(),
  repository_id uuid not null references public.github_repositories(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 255),
  commit_sha text not null check (commit_sha ~ '^[0-9a-f]{40}$'),
  is_default boolean not null default false,
  is_protected boolean not null default false,
  last_commit_at timestamptz,
  synced_at timestamptz not null default now(),
  unique (repository_id, name)
);

create index if not exists idx_gh_branches_repo on public.github_repository_branches(repository_id);

create table if not exists public.github_repository_imports (
  id uuid primary key default gen_random_uuid(),
  repository_id uuid not null references public.github_repositories(id) on delete restrict,
  cloud_project_id uuid references public.cloud_projects(id) on delete set null,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  organization_id uuid references public.organizations(id) on delete cascade,
  imported_by uuid not null references auth.users(id) on delete restrict,
  idempotency_key text not null unique check (char_length(idempotency_key) between 8 and 128),
  branch text not null,
  commit_sha text not null check (commit_sha ~ '^[0-9a-f]{40}$'),
  project_root text not null default '.',
  sync_enabled boolean not null default true,
  status text not null default 'ACTIVE' check (status in ('ACTIVE', 'DISCONNECTED', 'ACCESS_REVOKED')),
  last_synced_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_gh_imports_workspace on public.github_repository_imports(workspace_id, status);
create index if not exists idx_gh_imports_repo on public.github_repository_imports(repository_id);

create trigger trg_gh_imports_updated_at
  before update on public.github_repository_imports
  for each row execute function public.set_updated_at();

create table if not exists public.github_repository_analysis (
  id uuid primary key default gen_random_uuid(),
  repository_id uuid not null references public.github_repositories(id) on delete cascade,
  commit_sha text not null check (commit_sha ~ '^[0-9a-f]{40}$'),
  project_root text not null default '.',
  analysis_version text not null default '1.0.0',
  status text not null check (status in ('COMPLETE', 'PARTIAL_ANALYSIS', 'MISSING_METADATA')),
  package_manager text not null default 'unknown',
  runtime_readiness text not null,
  is_monorepo boolean not null default false,
  report jsonb not null default '{}'::jsonb,
  analyzed_at timestamptz not null default now(),
  unique (repository_id, commit_sha, project_root, analysis_version)
);

create index if not exists idx_gh_analysis_latest on public.github_repository_analysis(repository_id, analyzed_at desc);

create table if not exists public.github_repository_dependencies (
  id uuid primary key default gen_random_uuid(),
  analysis_id uuid not null references public.github_repository_analysis(id) on delete cascade,
  repository_id uuid not null references public.github_repositories(id) on delete cascade,
  package_name text not null,
  version_spec text not null,
  dependency_kind text not null check (dependency_kind in ('dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies')),
  created_at timestamptz not null default now()
);

create index if not exists idx_gh_deps_analysis on public.github_repository_dependencies(analysis_id);
create index if not exists idx_gh_deps_pkg on public.github_repository_dependencies(package_name);

create table if not exists public.github_integration_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  organization_id uuid references public.organizations(id) on delete set null,
  installation_id uuid references public.github_installations(id) on delete set null,
  repository_id uuid references public.github_repositories(id) on delete set null,
  event_type text not null,
  summary text not null check (char_length(summary) <= 500),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_gh_events_user on public.github_integration_events(user_id, created_at desc);
create index if not exists idx_gh_events_org on public.github_integration_events(organization_id, created_at desc);

create table if not exists public.github_sync_runs (
  id uuid primary key default gen_random_uuid(),
  repository_id uuid references public.github_repositories(id) on delete set null,
  installation_id uuid references public.github_installations(id) on delete set null,
  job_type text not null,
  status text not null check (status in ('RUNNING', 'COMPLETED', 'COMPLETED_WITH_WARNINGS', 'FAILED')),
  warnings text[] not null default '{}',
  started_at timestamptz not null default now(),
  finished_at timestamptz
);

-- Private server-only tables (NEVER directly exposed through PostgREST to browser/anon).
create table if not exists orbit_private.github_authorization_states (
  id uuid primary key default gen_random_uuid(),
  state_hash text not null unique check (char_length(state_hash) = 64),
  user_id uuid not null references auth.users(id) on delete cascade,
  session_id text not null,
  operation text not null check (operation in ('connect_account', 'install_app', 'reauthorize')),
  organization_id uuid references public.organizations(id) on delete cascade,
  return_to text not null default '/app/github',
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists orbit_private.github_credential_references (
  id uuid primary key default gen_random_uuid(),
  connection_id uuid not null references public.github_connections(id) on delete cascade,
  credential_kind text not null check (credential_kind in ('user_refresh_token_ref', 'user_access_token_ref')),
  vault_secret_ref text,
  expires_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists orbit_private.github_webhook_deliveries (
  id uuid primary key default gen_random_uuid(),
  delivery_id text not null unique check (char_length(delivery_id) between 1 and 128),
  event_name text not null check (char_length(event_name) between 1 and 64),
  action text,
  github_installation_id bigint,
  github_repository_id bigint,
  signature_verified boolean not null,
  status text not null default 'RECEIVED' check (status in ('RECEIVED', 'QUEUED', 'IGNORED', 'FAILED')),
  received_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '30 days')
);

create index if not exists idx_gh_deliveries_received on orbit_private.github_webhook_deliveries(received_at desc);

create table if not exists orbit_private.github_sync_jobs (
  id uuid primary key default gen_random_uuid(),
  job_type text not null check (
    job_type in (
      'INSTALLATION_REFRESH',
      'REPOSITORY_DISCOVERY',
      'REPOSITORY_METADATA_SYNC',
      'BRANCH_REFRESH',
      'DEPENDENCY_ANALYSIS',
      'REPOSITORY_RECONCILIATION',
      'PERMISSION_REVALIDATION',
      'ACCESS_REVOCATION',
      'IMPORT_ANALYSIS'
    )
  ),
  dedup_key text,
  installation_id uuid references public.github_installations(id) on delete cascade,
  repository_id uuid references public.github_repositories(id) on delete cascade,
  payload jsonb not null default '{}'::jsonb,
  state text not null default 'QUEUED' check (
    state in ('QUEUED', 'CLAIMED', 'RUNNING', 'COMPLETED', 'COMPLETED_WITH_WARNINGS', 'FAILED', 'RETRY_SCHEDULED', 'CANCELLED', 'DEAD_LETTER')
  ),
  attempt integer not null default 0,
  max_attempts integer not null default 5,
  run_after timestamptz not null default now(),
  worker_id text,
  lease_expires_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_gh_jobs_claim on orbit_private.github_sync_jobs(state, run_after);
create unique index if not exists idx_gh_jobs_active_dedup
  on orbit_private.github_sync_jobs(dedup_key)
  where dedup_key is not null and state in ('QUEUED', 'CLAIMED', 'RUNNING', 'RETRY_SCHEDULED');

-- Enable RLS on ALL Phase 09 tables.
alter table public.github_connections enable row level security;
alter table public.github_installations enable row level security;
alter table public.github_installation_bindings enable row level security;
alter table public.github_repositories enable row level security;
alter table public.github_installation_repositories enable row level security;
alter table public.github_repository_branches enable row level security;
alter table public.github_repository_imports enable row level security;
alter table public.github_repository_analysis enable row level security;
alter table public.github_repository_dependencies enable row level security;
alter table public.github_integration_events enable row level security;
alter table public.github_sync_runs enable row level security;
alter table orbit_private.github_authorization_states enable row level security;
alter table orbit_private.github_credential_references enable row level security;
alter table orbit_private.github_webhook_deliveries enable row level security;
alter table orbit_private.github_sync_jobs enable row level security;

-- Explicit minimal grants (no direct writes from anon; private schema inaccessible to clients).
revoke all on all tables in schema orbit_private from public, anon, authenticated;
grant select on public.github_connections to authenticated;
grant select on public.github_installation_bindings to authenticated;
grant select on public.github_installations to authenticated;
grant select on public.github_repositories to authenticated;
grant select on public.github_installation_repositories to authenticated;
grant select on public.github_repository_branches to authenticated;
grant select on public.github_repository_imports to authenticated;
grant select on public.github_repository_analysis to authenticated;
grant select on public.github_repository_dependencies to authenticated;
grant select on public.github_integration_events to authenticated;
grant select on public.github_sync_runs to authenticated;

-- Strict tenant-scoped RLS helper
create or replace function orbit_private.user_has_gh_installation(p_installation_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.github_installation_bindings b
    where b.installation_id = p_installation_id
      and b.status = 'ACTIVE'
      and (
        b.user_id = p_user_id
        or (b.organization_id is not null and orbit_private.is_org_member(b.organization_id, p_user_id))
      )
  );
$$;

revoke execute on function orbit_private.user_has_gh_installation(uuid, uuid) from public, anon;
grant execute on function orbit_private.user_has_gh_installation(uuid, uuid) to authenticated;

-- RLS policies
create policy gh_conn_select_self on public.github_connections
  for select to authenticated using (user_id = (select auth.uid()));

create policy gh_bindings_select_scoped on public.github_installation_bindings
  for select to authenticated using (
    user_id = (select auth.uid())
    or (organization_id is not null and orbit_private.is_org_member(organization_id, (select auth.uid())))
  );

create policy gh_installs_select_bound on public.github_installations
  for select to authenticated using (orbit_private.user_has_gh_installation(id, (select auth.uid())));

create policy gh_repos_select_bound on public.github_repositories
  for select to authenticated using (orbit_private.user_has_gh_installation(installation_id, (select auth.uid())));

create policy gh_install_repos_select_bound on public.github_installation_repositories
  for select to authenticated using (orbit_private.user_has_gh_installation(installation_id, (select auth.uid())));

create policy gh_branches_select_bound on public.github_repository_branches
  for select to authenticated using (
    exists (select 1 from public.github_repositories r where r.id = repository_id and orbit_private.user_has_gh_installation(r.installation_id, (select auth.uid())))
  );

create policy gh_imports_select_scoped on public.github_repository_imports
  for select to authenticated using (
    imported_by = (select auth.uid())
    or (organization_id is not null and orbit_private.is_org_member(organization_id, (select auth.uid())))
  );

create policy gh_analysis_select_bound on public.github_repository_analysis
  for select to authenticated using (
    exists (select 1 from public.github_repositories r where r.id = repository_id and orbit_private.user_has_gh_installation(r.installation_id, (select auth.uid())))
  );

create policy gh_deps_select_bound on public.github_repository_dependencies
  for select to authenticated using (
    exists (select 1 from public.github_repositories r where r.id = repository_id and orbit_private.user_has_gh_installation(r.installation_id, (select auth.uid())))
  );

create policy gh_events_select_scoped on public.github_integration_events
  for select to authenticated using (
    user_id = (select auth.uid())
    or (organization_id is not null and orbit_private.has_org_role(organization_id, (select auth.uid()), array['OWNER','ADMIN']::public.orbit_role[]))
  );

create policy gh_sync_runs_select_bound on public.github_sync_runs
  for select to authenticated using (
    installation_id is not null and orbit_private.user_has_gh_installation(installation_id, (select auth.uid()))
  );

-- Atomic job claiming RPC for privileged backend workers (service_role only).
create or replace function orbit_private.claim_github_sync_jobs(
  p_worker_id text,
  p_limit integer default 10,
  p_lease_seconds integer default 120
)
returns setof orbit_private.github_sync_jobs
language plpgsql
security definer
set search_path = ''
as $$
begin
  return query
  with candidate as (
    select id
    from orbit_private.github_sync_jobs
    where (
      state in ('QUEUED', 'RETRY_SCHEDULED') and run_after <= now()
    ) or (
      state in ('CLAIMED', 'RUNNING') and lease_expires_at is not null and lease_expires_at < now()
    )
    order by run_after asc
    limit greatest(1, least(p_limit, 50))
    for update skip locked
  )
  update orbit_private.github_sync_jobs j
  set state = 'CLAIMED',
      worker_id = p_worker_id,
      lease_expires_at = now() + make_interval(secs => p_lease_seconds),
      attempt = j.attempt + 1,
      updated_at = now()
  from candidate c
  where j.id = c.id
  returning j.*;
end;
$$;

revoke execute on function orbit_private.claim_github_sync_jobs(text, integer, integer) from public, anon, authenticated;


-- =============================================================================
-- MIGRATION 0008 | 0008_cloud_workspace_infrastructure.sql
-- =============================================================================

-- Orbit Phase 10 — Migration 0008: Cloud Workspace Infrastructure, Reservations, Snapshots & Metering
-- Reuses Phase 08 public.workspaces, public.organizations, and public.cloud_projects.
-- Sensitive internal node/job/lease/credential data stays inside orbit_private.

create table if not exists public.workspace_resource_profiles (
  id text primary key check (id in ('STARTER', 'STANDARD', 'PERFORMANCE', 'PROFESSIONAL')),
  display_name text not null,
  vcpu numeric(4,2) not null check (vcpu > 0),
  memory_mib integer not null check (memory_mib >= 256),
  persistent_storage_gib integer not null check (persistent_storage_gib >= 1),
  temp_storage_gib integer not null check (temp_storage_gib >= 1),
  pids_limit integer not null check (pids_limit >= 64),
  max_concurrent_workspaces integer not null check (max_concurrent_workspaces >= 1),
  idle_timeout_minutes integer not null check (idle_timeout_minutes >= 5),
  is_enabled boolean not null default true,
  updated_at timestamptz not null default now()
);

create table if not exists public.workspace_runtime_templates (
  id text primary key,
  version text not null default '1.0.0',
  display_name text not null,
  description text not null,
  supported_node_versions text[] not null default '{}',
  supported_package_managers text[] not null default '{}',
  approved_image_ref text,
  minimum_profile_id text references public.workspace_resource_profiles(id),
  supported boolean not null default false,
  updated_at timestamptz not null default now()
);

create table if not exists public.workspace_sources (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null unique references public.workspaces(id) on delete cascade,
  provider text not null check (provider in ('github', 'fixture')),
  github_repository_id bigint,
  branch text not null,
  commit_sha text not null check (commit_sha ~ '^[0-9a-f]{40}$'),
  project_root text not null default '.',
  last_verified_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table if not exists public.workspace_runtime_specs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null unique references public.workspaces(id) on delete cascade,
  template_id text not null references public.workspace_runtime_templates(id),
  template_version text not null default '1.0.0',
  profile_id text not null references public.workspace_resource_profiles(id),
  node_version text,
  package_manager text not null default 'unknown' check (package_manager in ('npm', 'pnpm', 'yarn', 'bun', 'unknown')),
  deployment_mode text not null default 'LOCAL_DEVELOPMENT' check (
    deployment_mode in ('LOCAL_DEVELOPMENT', 'SELF_HOSTED_TRUSTED', 'MANAGED_MULTI_TENANT')
  ),
  desired_state text not null default 'STOPPED' check (desired_state in ('RUNNING', 'STOPPED', 'DELETED')),
  observed_state text not null default 'DRAFT',
  runtime_generation integer not null default 1 check (runtime_generation >= 1),
  idle_timeout_minutes integer not null default 15,
  updated_at timestamptz not null default now()
);

create trigger trg_ws_runtime_specs_updated_at
  before update on public.workspace_runtime_specs
  for each row execute function public.set_updated_at();

create table if not exists public.workspace_volumes (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null unique references public.workspaces(id) on delete restrict,
  owner_user_id uuid not null references auth.users(id) on delete restrict,
  organization_id uuid references public.organizations(id) on delete restrict,
  quota_gib integer not null check (quota_gib >= 1),
  measured_used_mib integer,
  quota_enforced boolean not null default false,
  status text not null default 'PENDING' check (status in ('PENDING', 'ATTACHED', 'DETACHED', 'DELETING', 'DELETED')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.workspace_snapshots (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  owner_user_id uuid not null references auth.users(id) on delete restrict,
  organization_id uuid references public.organizations(id) on delete cascade,
  label text,
  snapshot_type text not null default 'manual' check (snapshot_type in ('manual', 'pre-destructive', 'scheduled')),
  consistency text not null default 'crash-consistent' check (
    consistency in ('crash-consistent', 'quiesced-filesystem', 'application-consistent')
  ),
  state text not null default 'REQUESTED' check (
    state in ('REQUESTED', 'QUEUED', 'PREPARING', 'CAPTURING', 'UPLOADING', 'VERIFYING', 'AVAILABLE', 'FAILED', 'RESTORING', 'DELETING', 'DELETED')
  ),
  source_commit_sha text,
  template_version text,
  measured_size_mib integer,
  integrity_sha256 text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.workspace_operations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  requested_by uuid references auth.users(id) on delete set null,
  operation_type text not null,
  requested_state text not null,
  observed_state text not null,
  runtime_generation integer not null,
  status text not null default 'QUEUED' check (status in ('QUEUED', 'RUNNING', 'COMPLETED', 'FAILED', 'RECOVERY_REQUIRED', 'CANCELLED')),
  failure_code text,
  started_at timestamptz not null default now(),
  completed_at timestamptz
);

create index if not exists idx_ws_ops_workspace on public.workspace_operations(workspace_id, started_at desc);

create table if not exists public.workspace_events (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  event_type text not null,
  summary text not null check (char_length(summary) <= 500),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.workspace_environment_variables (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  key text not null check (key ~ '^[A-Z][A-Z0-9_]{1,63}$'),
  value text not null check (char_length(value) <= 2048),
  is_public boolean not null default true,
  updated_at timestamptz not null default now(),
  unique (workspace_id, key)
);

-- Metadata-only secret references (NO raw secret values stored here).
create table if not exists public.workspace_secret_references (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null check (name ~ '^[A-Z][A-Z0-9_]{1,63}$'),
  scope text not null default 'runtime_only' check (scope in ('runtime_only')),
  configured boolean not null default false,
  updated_at timestamptz not null default now(),
  unique (workspace_id, name)
);

create table if not exists public.workspace_usage_samples (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  runtime_generation integer not null,
  sampled_at timestamptz not null default now(),
  requested_vcpu numeric(4,2) not null,
  reserved_vcpu numeric(4,2) not null,
  measured_cpu_millis integer,
  allocated_memory_mib integer not null,
  measured_memory_mib integer,
  persistent_storage_used_mib integer,
  quality text not null check (quality in ('MEASURED', 'ESTIMATED', 'UNAVAILABLE'))
);

create index if not exists idx_ws_usage_workspace on public.workspace_usage_samples(workspace_id, sampled_at desc);

create table if not exists public.workspace_ports (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  internal_port integer not null check (internal_port between 1024 and 65535),
  protocol text not null default 'http' check (protocol in ('http', 'https', 'ws')),
  visibility text not null default 'private' check (visibility in ('private', 'organization')),
  requires_auth boolean not null default true,
  status text not null default 'PLANNED_PHASE_11' check (status in ('OFFLINE', 'STARTING', 'READY', 'PLANNED_PHASE_11')),
  unique (workspace_id, internal_port)
);

-- Private infrastructure tables (NEVER exposed to browser/anon roles).
create table if not exists orbit_private.runtime_nodes (
  id uuid primary key default gen_random_uuid(),
  provider_id text not null,
  arch text not null,
  os text not null,
  isolation_model text not null,
  status text not null default 'OFFLINE' check (status in ('REGISTERING', 'HEALTHY', 'DEGRADED', 'DRAINING', 'OFFLINE', 'DISABLED')),
  allocatable_vcpu numeric(6,2) not null default 0,
  allocatable_memory_mib integer not null default 0,
  last_heartbeat_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists orbit_private.workspace_instances (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  runtime_generation integer not null,
  node_id uuid references orbit_private.runtime_nodes(id) on delete set null,
  provider_id text not null,
  provider_instance_ref text,
  observed_state text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, runtime_generation)
);

create table if not exists orbit_private.workspace_resource_reservations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  runtime_generation integer not null,
  profile_id text not null,
  vcpu numeric(4,2) not null,
  memory_mib integer not null,
  storage_gib integer not null,
  state text not null check (state in ('PENDING', 'RESERVED', 'ACTIVE', 'RELEASE_PENDING', 'RELEASED', 'EXPIRED', 'FAILED')),
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  unique (workspace_id, runtime_generation)
);

create table if not exists orbit_private.workspace_jobs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  runtime_generation integer not null,
  job_type text not null,
  dedup_key text,
  state text not null default 'QUEUED' check (
    state in ('QUEUED', 'CLAIMED', 'RUNNING', 'COMPLETED', 'FAILED', 'RETRY_SCHEDULED', 'CANCELLED', 'DEAD_LETTER')
  ),
  attempt integer not null default 0,
  max_attempts integer not null default 5,
  run_after timestamptz not null default now(),
  worker_id text,
  lease_expires_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_ws_jobs_claim on orbit_private.workspace_jobs(state, run_after);

create table if not exists orbit_private.dependency_cache_entries (
  id uuid primary key default gen_random_uuid(),
  scope text not null check (scope in ('PUBLIC_VERIFIED_PACKAGE_CACHE', 'TENANT_PRIVATE_PACKAGE_CACHE', 'WORKSPACE_PRIVATE_CACHE', 'DISPOSABLE_INSTALLATION_CACHE')),
  tenant_id uuid,
  package_manager text not null,
  cache_key text not null unique,
  size_mib integer,
  hit_count integer not null default 0,
  miss_count integer not null default 0,
  updated_at timestamptz not null default now()
);

-- Enable RLS across all Phase 10 tables.
alter table public.workspace_resource_profiles enable row level security;
alter table public.workspace_runtime_templates enable row level security;
alter table public.workspace_sources enable row level security;
alter table public.workspace_runtime_specs enable row level security;
alter table public.workspace_volumes enable row level security;
alter table public.workspace_snapshots enable row level security;
alter table public.workspace_operations enable row level security;
alter table public.workspace_events enable row level security;
alter table public.workspace_environment_variables enable row level security;
alter table public.workspace_secret_references enable row level security;
alter table public.workspace_usage_samples enable row level security;
alter table public.workspace_ports enable row level security;
alter table orbit_private.runtime_nodes enable row level security;
alter table orbit_private.workspace_instances enable row level security;
alter table orbit_private.workspace_resource_reservations enable row level security;
alter table orbit_private.workspace_jobs enable row level security;
alter table orbit_private.dependency_cache_entries enable row level security;

revoke all on all tables in schema orbit_private from public, anon, authenticated;
grant select on public.workspace_resource_profiles to authenticated;
grant select on public.workspace_runtime_templates to authenticated;
grant select on public.workspace_sources to authenticated;
grant select on public.workspace_runtime_specs to authenticated;
grant select on public.workspace_volumes to authenticated;
grant select on public.workspace_snapshots to authenticated;
grant select on public.workspace_operations to authenticated;
grant select on public.workspace_events to authenticated;
grant select on public.workspace_environment_variables to authenticated;
grant select on public.workspace_secret_references to authenticated;
grant select on public.workspace_usage_samples to authenticated;
grant select on public.workspace_ports to authenticated;

create or replace function orbit_private.user_can_read_workspace(p_workspace_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.workspaces w
    where w.id = p_workspace_id
      and (
        w.owner_user_id = p_user_id
        or (w.organization_id is not null and w.visibility = 'organization' and orbit_private.is_org_member(w.organization_id, p_user_id))
        or exists (select 1 from public.workspace_members wm where wm.workspace_id = w.id and wm.user_id = p_user_id)
      )
  );
$$;

revoke execute on function orbit_private.user_can_read_workspace(uuid, uuid) from public, anon;
grant execute on function orbit_private.user_can_read_workspace(uuid, uuid) to authenticated;

create policy ws_profiles_read on public.workspace_resource_profiles for select to authenticated using (true);
create policy ws_templates_read on public.workspace_runtime_templates for select to authenticated using (true);
create policy ws_sources_read on public.workspace_sources for select to authenticated using (orbit_private.user_can_read_workspace(workspace_id, (select auth.uid())));
create policy ws_specs_read on public.workspace_runtime_specs for select to authenticated using (orbit_private.user_can_read_workspace(workspace_id, (select auth.uid())));
create policy ws_volumes_read on public.workspace_volumes for select to authenticated using (orbit_private.user_can_read_workspace(workspace_id, (select auth.uid())));
create policy ws_snapshots_read on public.workspace_snapshots for select to authenticated using (orbit_private.user_can_read_workspace(workspace_id, (select auth.uid())));
create policy ws_ops_read on public.workspace_operations for select to authenticated using (orbit_private.user_can_read_workspace(workspace_id, (select auth.uid())));
create policy ws_events_read on public.workspace_events for select to authenticated using (orbit_private.user_can_read_workspace(workspace_id, (select auth.uid())));
create policy ws_env_read on public.workspace_environment_variables for select to authenticated using (orbit_private.user_can_read_workspace(workspace_id, (select auth.uid())));
create policy ws_secret_refs_read on public.workspace_secret_references for select to authenticated using (orbit_private.user_can_read_workspace(workspace_id, (select auth.uid())));
create policy ws_usage_read on public.workspace_usage_samples for select to authenticated using (orbit_private.user_can_read_workspace(workspace_id, (select auth.uid())));
create policy ws_ports_read on public.workspace_ports for select to authenticated using (orbit_private.user_can_read_workspace(workspace_id, (select auth.uid())));

-- Atomic job claiming RPC for trusted workers only.
create or replace function orbit_private.claim_workspace_jobs(
  p_worker_id text,
  p_limit integer default 10,
  p_lease_seconds integer default 120
)
returns setof orbit_private.workspace_jobs
language plpgsql
security definer
set search_path = ''
as $$
begin
  return query
  with candidate as (
    select id
    from orbit_private.workspace_jobs
    where (state in ('QUEUED', 'RETRY_SCHEDULED') and run_after <= now())
       or (state in ('CLAIMED', 'RUNNING') and lease_expires_at is not null and lease_expires_at < now())
    order by run_after asc
    limit greatest(1, least(p_limit, 50))
    for update skip locked
  )
  update orbit_private.workspace_jobs j
  set state = 'CLAIMED',
      worker_id = p_worker_id,
      lease_expires_at = now() + make_interval(secs => p_lease_seconds),
      attempt = j.attempt + 1,
      updated_at = now()
  from candidate c
  where j.id = c.id
  returning j.*;
end;
$$;

revoke execute on function orbit_private.claim_workspace_jobs(text, integer, integer) from public, anon, authenticated;


-- =============================================================================
-- MIGRATION 0009 | 0009_orbit_studio.sql
-- =============================================================================

-- Orbit Phase 11 — Migration 0009: Orbit Studio Preferences, Layouts, Sessions, History & Trash
-- Never stores every keystroke or raw terminal transcripts. Private transport grants live in orbit_private.

create table if not exists public.studio_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  settings jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.studio_workspace_layouts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  layout jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  unique (workspace_id, user_id)
);

create table if not exists public.studio_sessions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  runtime_generation integer not null,
  status text not null default 'ACTIVE' check (status in ('ACTIVE', 'DISCONNECTED', 'REVOKED', 'EXPIRED')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);

create table if not exists public.studio_trash_entries (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  original_path text not null,
  trashed_by uuid references auth.users(id) on delete set null,
  size_bytes bigint not null default 0,
  trashed_at timestamptz not null default now(),
  restored_at timestamptz
);

create table if not exists public.studio_terminal_sessions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  runtime_generation integer not null,
  label text not null default 'Terminal',
  status text not null default 'DISCONNECTED' check (
    status in ('CONNECTING', 'CONNECTED', 'DISCONNECTED', 'RECONNECTING', 'EXITED', 'FAILED', 'REVOKED')
  ),
  exit_code integer,
  created_at timestamptz not null default now(),
  ended_at timestamptz
);

create table if not exists public.studio_preview_sessions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  internal_port integer not null check (internal_port between 1024 and 65535),
  runtime_generation integer not null,
  status text not null default 'OFFLINE' check (status in ('OFFLINE', 'STARTING', 'READY', 'EXPIRED', 'REVOKED')),
  created_at timestamptz not null default now(),
  expires_at timestamptz
);

create table if not exists public.studio_keybindings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  bindings jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

-- Private server-only connection grants (short-lived token digests, NEVER raw browser secrets).
create table if not exists orbit_private.studio_connection_grants (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.studio_sessions(id) on delete cascade,
  token_hash text not null unique check (char_length(token_hash) = 64),
  scope text not null check (scope in ('files', 'terminal', 'preview', 'lsp')),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.studio_preferences enable row level security;
alter table public.studio_workspace_layouts enable row level security;
alter table public.studio_sessions enable row level security;
alter table public.studio_trash_entries enable row level security;
alter table public.studio_terminal_sessions enable row level security;
alter table public.studio_preview_sessions enable row level security;
alter table public.studio_keybindings enable row level security;
alter table orbit_private.studio_connection_grants enable row level security;

revoke all on all tables in schema orbit_private from public, anon, authenticated;
grant select, insert, update on public.studio_preferences to authenticated;
grant select, insert, update on public.studio_workspace_layouts to authenticated;
grant select on public.studio_sessions to authenticated;
grant select on public.studio_trash_entries to authenticated;
grant select on public.studio_terminal_sessions to authenticated;
grant select on public.studio_preview_sessions to authenticated;
grant select, insert, update on public.studio_keybindings to authenticated;

create policy studio_prefs_self on public.studio_preferences for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy studio_layouts_self on public.studio_workspace_layouts for all to authenticated using (user_id = (select auth.uid()) and orbit_private.user_can_read_workspace(workspace_id, (select auth.uid()))) with check (user_id = (select auth.uid()) and orbit_private.user_can_read_workspace(workspace_id, (select auth.uid())));
create policy studio_sessions_self on public.studio_sessions for select to authenticated using (user_id = (select auth.uid()));
create policy studio_trash_read on public.studio_trash_entries for select to authenticated using (orbit_private.user_can_read_workspace(workspace_id, (select auth.uid())));
create policy studio_terms_self on public.studio_terminal_sessions for select to authenticated using (user_id = (select auth.uid()));
create policy studio_previews_self on public.studio_preview_sessions for select to authenticated using (user_id = (select auth.uid()));
create policy studio_keys_self on public.studio_keybindings for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));


-- =============================================================================
-- MIGRATION 0010 | 0010_remote_builds_and_caching.sql
-- =============================================================================

-- Orbit Phase 12 — Migration 0010: Remote Builds, Distributed Caching & Private Build Artifacts
-- Additive migration preserving Phases 08–11. Sensitive leases/logs live inside orbit_private.

create table if not exists public.build_requests (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  project_id uuid references public.cloud_projects(id) on delete set null,
  actor_user_id uuid not null references auth.users(id) on delete restrict,
  idempotency_key text not null check (char_length(idempotency_key) between 8 and 128),
  spec_version text not null default '1.0.0',
  spec jsonb not null,
  source_kind text not null check (source_kind in ('github-commit', 'studio-snapshot')),
  source_ref text not null,
  framework text not null,
  state text not null default 'QUEUED' check (
    state in ('QUEUED', 'PREPARING', 'RUNNING', 'FINALIZING', 'SUCCEEDED', 'FAILED', 'CANCEL_REQUESTED', 'CANCELLED', 'TIMED_OUT')
  ),
  latest_attempt_generation integer not null default 0,
  failure_category text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (actor_user_id, tenant_id, idempotency_key)
);

create index if not exists idx_build_requests_ws on public.build_requests(workspace_id, created_at desc);

create table if not exists public.build_attempts (
  id uuid primary key default gen_random_uuid(),
  build_id uuid not null references public.build_requests(id) on delete cascade,
  attempt_generation integer not null,
  worker_id text,
  state text not null default 'QUEUED' check (
    state in ('QUEUED', 'PREPARING', 'RUNNING', 'FINALIZING', 'SUCCEEDED', 'FAILED', 'CANCEL_REQUESTED', 'CANCELLED', 'TIMED_OUT')
  ),
  cache_outcome text check (cache_outcome in ('HIT', 'MISS', 'BYPASS', 'CORRUPT', 'UNAVAILABLE')),
  cache_reason text,
  started_at timestamptz,
  finished_at timestamptz,
  unique (build_id, attempt_generation)
);

create table if not exists public.build_tasks (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references public.build_attempts(id) on delete cascade,
  task_name text not null,
  package_name text not null,
  state text not null,
  cache_key text,
  cache_outcome text check (cache_outcome in ('HIT', 'MISS', 'BYPASS', 'CORRUPT', 'UNAVAILABLE')),
  duration_ms integer,
  exit_code integer
);

create table if not exists public.build_events (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references public.build_attempts(id) on delete cascade,
  sequence integer not null,
  event_type text not null,
  message text not null check (char_length(message) <= 4000),
  created_at timestamptz not null default now(),
  unique (attempt_id, sequence)
);

create table if not exists public.build_artifacts (
  id uuid primary key default gen_random_uuid(),
  build_id uuid not null references public.build_requests(id) on delete cascade,
  attempt_id uuid not null references public.build_attempts(id) on delete cascade,
  tenant_id uuid not null,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  artifact_kind text not null,
  manifest_sha256 text not null,
  total_bytes bigint not null check (total_bytes >= 0),
  retained boolean not null default true,
  availability text not null default 'AVAILABLE' check (availability in ('AVAILABLE', 'MISSING', 'EXPIRED', 'REVOKED', 'FAILED')),
  expires_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.build_artifact_files (
  id uuid primary key default gen_random_uuid(),
  artifact_id uuid not null references public.build_artifacts(id) on delete cascade,
  relative_path text not null,
  size_bytes bigint not null,
  sha256 text not null
);

create table if not exists public.build_cache_entries (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  project_id uuid not null,
  trust_class text not null,
  cache_key text not null,
  category_digests jsonb not null default '{}'::jsonb,
  producer_build_id uuid references public.build_requests(id) on delete set null,
  artifact_id uuid references public.build_artifacts(id) on delete set null,
  total_bytes bigint not null default 0,
  created_at timestamptz not null default now(),
  expires_at timestamptz,
  unique (tenant_id, project_id, trust_class, cache_key)
);

create table if not exists public.build_diagnostics (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references public.build_attempts(id) on delete cascade,
  severity text not null check (severity in ('error', 'warning', 'info')),
  category text not null,
  file_path text,
  line integer,
  message text not null
);

create table if not exists public.build_resource_usage (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references public.build_attempts(id) on delete cascade,
  queue_ms integer,
  install_ms integer,
  execute_ms integer,
  verify_ms integer,
  transfer_ms integer,
  measured_cpu_millis integer,
  measured_memory_mib integer
);

create table if not exists public.build_configurations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null,
  spec jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.build_retention_policies (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null unique,
  artifact_retention_days integer not null default 30,
  cache_retention_days integer not null default 14,
  updated_at timestamptz not null default now()
);

-- Private server-only coordination tables (NEVER exposed to browser/anon).
create table if not exists orbit_private.build_cache_leases (
  scoped_key text primary key,
  attempt_id uuid not null references public.build_attempts(id) on delete cascade,
  lease_expires_at timestamptz not null
);

create table if not exists orbit_private.build_log_references (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null unique references public.build_attempts(id) on delete cascade,
  storage_ref text not null,
  truncated boolean not null default false,
  byte_count bigint not null default 0
);

alter table public.build_requests enable row level security;
alter table public.build_attempts enable row level security;
alter table public.build_tasks enable row level security;
alter table public.build_events enable row level security;
alter table public.build_artifacts enable row level security;
alter table public.build_artifact_files enable row level security;
alter table public.build_cache_entries enable row level security;
alter table public.build_diagnostics enable row level security;
alter table public.build_resource_usage enable row level security;
alter table public.build_configurations enable row level security;
alter table public.build_retention_policies enable row level security;
alter table orbit_private.build_cache_leases enable row level security;
alter table orbit_private.build_log_references enable row level security;

revoke all on all tables in schema orbit_private from public, anon, authenticated;
grant select on public.build_requests, public.build_attempts, public.build_tasks, public.build_events,
  public.build_artifacts, public.build_artifact_files, public.build_diagnostics, public.build_resource_usage,
  public.build_configurations to authenticated;

create policy build_req_read on public.build_requests for select to authenticated
  using (orbit_private.user_can_read_workspace(workspace_id, (select auth.uid())));
create policy build_att_read on public.build_attempts for select to authenticated
  using (exists (select 1 from public.build_requests br where br.id = build_id and orbit_private.user_can_read_workspace(br.workspace_id, (select auth.uid()))));
create policy build_art_read on public.build_artifacts for select to authenticated
  using (orbit_private.user_can_read_workspace(workspace_id, (select auth.uid())));
create policy build_events_read on public.build_events for select to authenticated
  using (exists (select 1 from public.build_attempts ba join public.build_requests br on br.id = ba.build_id where ba.id = attempt_id and orbit_private.user_can_read_workspace(br.workspace_id, (select auth.uid()))));
create policy build_tasks_read on public.build_tasks for select to authenticated
  using (exists (select 1 from public.build_attempts ba join public.build_requests br on br.id = ba.build_id where ba.id = attempt_id and orbit_private.user_can_read_workspace(br.workspace_id, (select auth.uid()))));
create policy build_diag_read on public.build_diagnostics for select to authenticated
  using (exists (select 1 from public.build_attempts ba join public.build_requests br on br.id = ba.build_id where ba.id = attempt_id and orbit_private.user_can_read_workspace(br.workspace_id, (select auth.uid()))));
create policy build_usage_read on public.build_resource_usage for select to authenticated
  using (exists (select 1 from public.build_attempts ba join public.build_requests br on br.id = ba.build_id where ba.id = attempt_id and orbit_private.user_can_read_workspace(br.workspace_id, (select auth.uid()))));
create policy build_cfg_read on public.build_configurations for select to authenticated
  using (orbit_private.user_can_read_workspace(workspace_id, (select auth.uid())));
create policy build_art_files_read on public.build_artifact_files for select to authenticated
  using (exists (select 1 from public.build_artifacts a where a.id = artifact_id and orbit_private.user_can_read_workspace(a.workspace_id, (select auth.uid()))));

-- Atomic build claiming RPC with SKIP LOCKED for trusted build workers only.
create or replace function orbit_private.claim_build_requests(
  p_worker_id text,
  p_limit integer default 5
)
returns setof public.build_requests
language plpgsql
security definer
set search_path = ''
as $$
begin
  return query
  with candidate as (
    select id from public.build_requests
    where state = 'QUEUED'
    order by created_at asc
    limit greatest(1, least(p_limit, 20))
    for update skip locked
  )
  update public.build_requests br
  set state = 'PREPARING',
      latest_attempt_generation = br.latest_attempt_generation + 1,
      updated_at = now()
  from candidate c
  where br.id = c.id
  returning br.*;
end;
$$;

revoke execute on function orbit_private.claim_build_requests(text, integer) from public, anon, authenticated;


-- =============================================================================
-- MIGRATION 0011 | 0011_self_host_and_operations.sql
-- =============================================================================

-- Orbit Phase 13 — Migration 0011: Self-Hosting, Instance Operators, Backups & Operations Audit
-- Additive migration preserving Phases 08–12.
-- IMPORTANT: An instance operator is explicitly DISTINCT from an organization owner.

create table if not exists orbit_private.instance_state (
  installation_id text primary key,
  release_version text not null,
  schema_version text not null default '0011_self_host_and_operations',
  mode text not null default 'local-dev' check (mode in ('local-dev', 'single-server')),
  public_registration_enabled boolean not null default false,
  untrusted_execution_enabled boolean not null default false,
  outbound_mail_enabled boolean not null default false,
  webhooks_enabled boolean not null default false,
  scheduled_jobs_enabled boolean not null default false,
  worker_claims_enabled boolean not null default false,
  last_backup_id text,
  last_verified_restore_at timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists orbit_private.instance_operators (
  user_id uuid primary key references auth.users(id) on delete cascade,
  installation_id text not null references orbit_private.instance_state(installation_id) on delete cascade,
  granted_by text not null check (granted_by in ('operator-enrollment-token', 'operator-cli')),
  created_at timestamptz not null default now()
);

create table if not exists orbit_private.operator_enrollment_tokens (
  token_hash text primary key,
  installation_id text not null references orbit_private.instance_state(installation_id) on delete cascade,
  expires_at timestamptz not null,
  claimed_by_user_id uuid references auth.users(id) on delete set null,
  claimed_at timestamptz,
  created_at timestamptz not null default now()
);

create or replace function orbit_private.is_instance_operator(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from orbit_private.instance_operators where user_id = p_user_id
  );
$$;

-- Safe self-check wrapper exposed to authenticated callers (cannot probe arbitrary user IDs).
create or replace function public.am_i_instance_operator()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select orbit_private.is_instance_operator(auth.uid());
$$;

revoke all on function public.am_i_instance_operator() from public, anon;
grant execute on function public.am_i_instance_operator() to authenticated;

-- Atomic single-use expiring initial operator claim. Never grants access to public signups without a valid token.
create or replace function orbit_private.claim_initial_operator(
  p_token_hash text,
  p_installation_id text,
  p_user_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_token record;
begin
  if exists (select 1 from orbit_private.instance_operators where installation_id = p_installation_id) then
    return false;
  end if;

  select * into v_token
  from orbit_private.operator_enrollment_tokens
  where token_hash = p_token_hash
    and installation_id = p_installation_id
  for update;

  if not found then
    return false;
  end if;
  if v_token.claimed_by_user_id is not null or v_token.expires_at < now() then
    return false;
  end if;

  update orbit_private.operator_enrollment_tokens
  set claimed_by_user_id = p_user_id, claimed_at = now()
  where token_hash = p_token_hash;

  insert into orbit_private.instance_operators (user_id, installation_id, granted_by)
  values (p_user_id, p_installation_id, 'operator-enrollment-token');

  insert into public.infrastructure_operations (action, outcome, actor_user_id, detail)
  values ('operator.enroll', 'OK', p_user_id, 'Initial instance operator enrolled via single-use token.');

  return true;
end;
$$;

create table if not exists public.infrastructure_backups (
  id uuid primary key default gen_random_uuid(),
  backup_id text unique not null,
  installation_id text not null,
  release_version text not null,
  schema_version text not null,
  backup_key_id text not null,
  object_count integer not null check (object_count >= 0),
  total_bytes bigint not null check (total_bytes >= 0),
  manifest_sha256 text not null,
  exclusions jsonb not null default '[]'::jsonb,
  verified boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.infrastructure_operations (
  id uuid primary key default gen_random_uuid(),
  action text not null,
  outcome text not null check (outcome in ('OK', 'FAILED', 'ROLLED_BACK', 'BLOCKED')),
  actor_user_id uuid references auth.users(id) on delete set null,
  request_id text,
  detail text not null check (char_length(detail) <= 2000),
  created_at timestamptz not null default now()
);

create table if not exists public.storage_class_snapshots (
  id uuid primary key default gen_random_uuid(),
  installation_id text not null,
  data_class text not null check (
    data_class in ('studio-files', 'retained-artifacts', 'durable-snapshots', 'dependency-cache', 'build-cache', 'logs')
  ),
  logical_bytes bigint not null check (logical_bytes >= 0),
  unique_inode_bytes bigint,
  file_count integer not null check (file_count >= 0),
  durable boolean not null,
  measured_at timestamptz not null default now()
);

alter table public.infrastructure_backups enable row level security;
alter table public.infrastructure_operations enable row level security;
alter table public.storage_class_snapshots enable row level security;

drop policy if exists infra_backups_operator_select on public.infrastructure_backups;
create policy infra_backups_operator_select on public.infrastructure_backups
  for select to authenticated
  using (orbit_private.is_instance_operator(auth.uid()));

drop policy if exists infra_ops_operator_select on public.infrastructure_operations;
create policy infra_ops_operator_select on public.infrastructure_operations
  for select to authenticated
  using (orbit_private.is_instance_operator(auth.uid()));

drop policy if exists storage_snapshots_operator_select on public.storage_class_snapshots;
create policy storage_snapshots_operator_select on public.storage_class_snapshots
  for select to authenticated
  using (orbit_private.is_instance_operator(auth.uid()));

revoke all on orbit_private.instance_state from anon, authenticated;
revoke all on orbit_private.instance_operators from anon, authenticated;
revoke all on orbit_private.operator_enrollment_tokens from anon, authenticated;
revoke all on function orbit_private.claim_initial_operator(text, text, uuid) from anon;


-- =============================================================================
-- MIGRATION 0012 | 0012_monetization_billing_and_metering.sql
-- =============================================================================

-- Orbit Phase 14 — Migration 0012: Monetization, Subscriptions, Usage Metering & Billing
-- Additive migration preserving Phases 08–13.
-- All monetary amounts stored as integer minor currency units (never floats).
-- Direct browser mutations on financial records are strictly blocked by RLS.

create table if not exists orbit_private.platform_finance_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create or replace function public.am_i_platform_finance_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from orbit_private.platform_finance_admins where user_id = auth.uid()
  );
$$;
revoke all on function public.am_i_platform_finance_admin() from public, anon;
grant execute on function public.am_i_platform_finance_admin() to authenticated;

create table if not exists public.billing_plan_versions (
  id uuid primary key default gen_random_uuid(),
  plan_id text not null check (plan_id in ('community', 'cloud-free', 'pro', 'team')),
  version text not null,
  display_name text not null,
  illustrative_only boolean not null default true,
  entitlements jsonb not null,
  created_at timestamptz not null default now(),
  unique (plan_id, version)
);

create table if not exists public.billing_plan_prices (
  price_version_id text primary key,
  plan_version_id uuid not null references public.billing_plan_versions(id) on delete restrict,
  currency text not null check (currency in ('INR', 'USD')),
  interval text not null check (interval in ('monthly', 'annual')),
  amount_minor bigint not null check (amount_minor >= 0),
  provider text not null check (provider in ('none', 'razorpay-test', 'deterministic-test')),
  environment text not null check (environment in ('test', 'sandbox', 'live')),
  provider_plan_id text,
  created_at timestamptz not null default now()
);

create table if not exists public.billing_accounts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null unique references public.organizations(id) on delete cascade,
  provider text not null check (provider in ('none', 'razorpay-test', 'deterministic-test')),
  environment text not null default 'test' check (environment in ('test', 'sandbox', 'live')),
  provider_customer_id text,
  currency text not null default 'INR' check (currency in ('INR', 'USD')),
  overage_cap_minor bigint not null default 0 check (overage_cap_minor >= 0),
  overage_consent_given boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists idx_billing_customer_unique
  on public.billing_accounts(provider, environment, provider_customer_id)
  where provider_customer_id is not null;

create table if not exists public.organization_subscriptions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  plan_id text not null check (plan_id in ('community', 'cloud-free', 'pro', 'team')),
  price_version_id text not null references public.billing_plan_prices(price_version_id) on delete restrict,
  provider_subscription_id text unique,
  access_state text not null check (
    access_state in ('pending', 'active', 'past_due', 'grace', 'scheduled_cancel', 'expired', 'recovered')
  ),
  cancel_at_period_end boolean not null default false,
  current_period_start timestamptz not null,
  current_period_end timestamptz not null,
  check (current_period_end > current_period_start),
  updated_at timestamptz not null default now()
);

create table if not exists public.usage_reservations (
  operation_id text primary key,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  resource text not null check (
    resource in ('build_seconds', 'workspace_seconds', 'storage_bytes', 'storage_byte_seconds', 'seats')
  ),
  period_key text not null,
  reserved_quantity bigint not null check (reserved_quantity >= 0),
  reserved_amount_minor bigint not null default 0 check (reserved_amount_minor >= 0),
  worker_lease_generation integer not null default 1,
  status text not null default 'OPEN' check (status in ('OPEN', 'SETTLED', 'RELEASED')),
  settled_quantity bigint,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create table if not exists public.usage_ledger (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  source_event_id text not null,
  resource text not null check (
    resource in ('build_seconds', 'workspace_seconds', 'storage_bytes', 'storage_byte_seconds', 'seats')
  ),
  period_key text not null,
  quantity bigint not null check (quantity >= 0),
  billable boolean not null default true,
  amount_minor bigint not null default 0 check (amount_minor >= 0),
  currency text not null check (currency in ('INR', 'USD')),
  correction_of_id uuid references public.usage_ledger(id) on delete restrict,
  occurred_at timestamptz not null,
  received_at timestamptz not null default now(),
  unique (organization_id, source_event_id)
);

create table if not exists public.usage_period_summaries (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  period_key text not null,
  resource text not null,
  used_quantity bigint not null default 0 check (used_quantity >= 0),
  updated_at timestamptz not null default now(),
  primary key (organization_id, period_key, resource)
);

create table if not exists orbit_private.payment_webhook_inbox (
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  environment text not null,
  provider_event_id text not null,
  event_type text not null,
  status text not null default 'PENDING' check (status in ('PENDING', 'PROCESSED', 'DUPLICATE', 'DEAD_LETTER')),
  attempts integer not null default 0,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  unique (provider, environment, provider_event_id)
);

create table if not exists public.billing_invoices (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  provider_invoice_id text unique,
  environment text not null default 'test' check (environment in ('test', 'sandbox', 'live')),
  currency text not null check (currency in ('INR', 'USD')),
  subtotal_minor bigint not null check (subtotal_minor >= 0),
  total_minor bigint not null check (total_minor >= 0),
  status text not null check (status in ('preview', 'issued', 'paid', 'void')),
  period_start timestamptz not null,
  period_end timestamptz not null,
  created_at timestamptz not null default now()
);

create table if not exists public.billing_payments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  invoice_id uuid references public.billing_invoices(id) on delete set null,
  provider_payment_id text unique not null,
  environment text not null default 'test' check (environment in ('test', 'sandbox', 'live')),
  currency text not null check (currency in ('INR', 'USD')),
  amount_minor bigint not null check (amount_minor >= 0),
  status text not null check (status in ('captured', 'failed')),
  created_at timestamptz not null default now()
);

create table if not exists public.billing_refunds (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null references public.billing_payments(id) on delete restrict,
  provider_refund_id text unique not null,
  amount_minor bigint not null check (amount_minor > 0),
  currency text not null check (currency in ('INR', 'USD')),
  reason text,
  created_at timestamptz not null default now()
);

create table if not exists public.billing_audit_logs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations(id) on delete set null,
  actor_user_id uuid references auth.users(id) on delete set null,
  operation text not null,
  outcome text not null,
  correlation_id text,
  created_at timestamptz not null default now()
);

alter table public.billing_plan_versions enable row level security;
alter table public.billing_plan_prices enable row level security;
alter table public.billing_accounts enable row level security;
alter table public.organization_subscriptions enable row level security;
alter table public.usage_reservations enable row level security;
alter table public.usage_ledger enable row level security;
alter table public.usage_period_summaries enable row level security;
alter table public.billing_invoices enable row level security;
alter table public.billing_payments enable row level security;
alter table public.billing_refunds enable row level security;
alter table public.billing_audit_logs enable row level security;

revoke all on orbit_private.platform_finance_admins from anon, authenticated;
revoke all on orbit_private.payment_webhook_inbox from anon, authenticated;

-- Public read-only catalog visibility; zero client writes anywhere in billing.
drop policy if exists billing_plans_select_all on public.billing_plan_versions;
create policy billing_plans_select_all on public.billing_plan_versions for select using (true);

drop policy if exists billing_prices_select_all on public.billing_plan_prices;
create policy billing_prices_select_all on public.billing_plan_prices for select using (true);

-- Tenant-scoped reads for org owners/members (direct INSERT/UPDATE/DELETE intentionally absent = denied).
drop policy if exists billing_usage_member_select on public.usage_period_summaries;
create policy billing_usage_member_select on public.usage_period_summaries
  for select to authenticated
  using (
    exists (
      select 1 from public.organization_members m
      where m.organization_id = usage_period_summaries.organization_id
        and m.user_id = auth.uid()
        and m.status = 'ACTIVE'
    )
  );

drop policy if exists billing_invoices_owner_select on public.billing_invoices;
create policy billing_invoices_owner_select on public.billing_invoices
  for select to authenticated
  using (
    public.am_i_platform_finance_admin() or exists (
      select 1 from public.organization_members m
      where m.organization_id = billing_invoices.organization_id
        and m.user_id = auth.uid()
        and m.role = 'OWNER'
        and m.status = 'ACTIVE'
    )
  );

drop policy if exists billing_payments_finance_select on public.billing_payments;
create policy billing_payments_finance_select on public.billing_payments
  for select to authenticated
  using (public.am_i_platform_finance_admin());

drop policy if exists billing_refunds_finance_select on public.billing_refunds;
create policy billing_refunds_finance_select on public.billing_refunds
  for select to authenticated
  using (public.am_i_platform_finance_admin());


-- =============================================================================
-- MIGRATION 0013 | 0013_github_private_rpc.sql
-- =============================================================================

-- Server-only entry points for PostgREST. Keep orbit_private outside exposed schemas.
-- Each enqueue call commits its delivery and job together or rolls back both.

create or replace function public.orbit_github_create_state(
  p_state_hash text, p_user_id uuid, p_session_id text, p_operation text,
  p_organization_id uuid, p_return_to text, p_expires_at timestamptz
)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_organization_id is not null
     and not orbit_private.is_org_member(p_organization_id, p_user_id) then
    raise exception 'Organization membership required' using errcode = '42501';
  end if;
  insert into orbit_private.github_authorization_states
    (state_hash, user_id, session_id, operation, organization_id, return_to, expires_at)
  values
    (p_state_hash, p_user_id, p_session_id, p_operation, p_organization_id, p_return_to, p_expires_at);
end;
$$;

create or replace function public.orbit_github_find_state(
  p_state_hash text, p_user_id uuid, p_install boolean
)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'state_hash', s.state_hash, 'user_id', s.user_id, 'operation', s.operation,
    'organization_id', s.organization_id, 'return_to', s.return_to,
    'expires_at', s.expires_at, 'consumed_at', s.consumed_at
  )
  from orbit_private.github_authorization_states s
  where s.state_hash = p_state_hash and s.user_id = p_user_id
    and (s.operation = 'install_app') = p_install;
$$;

create or replace function public.orbit_github_consume_state(
  p_state_hash text, p_user_id uuid, p_install boolean, p_consumed_at timestamptz
)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update orbit_private.github_authorization_states s
  set consumed_at = p_consumed_at
  where s.state_hash = p_state_hash and s.user_id = p_user_id
    and (s.operation = 'install_app') = p_install
    and s.consumed_at is null and s.expires_at > now();
  return found;
end;
$$;

create or replace function public.orbit_github_enqueue_webhook(
  p_delivery_id text, p_event_name text, p_action text, p_installation_id bigint,
  p_repository_id bigint, p_job_type text, p_dedup_key text
)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_delivery_status text;
  v_job_inserted boolean := false;
begin
  insert into orbit_private.github_webhook_deliveries
    (delivery_id, event_name, action, github_installation_id, github_repository_id, signature_verified, status)
  values
    (p_delivery_id, p_event_name, p_action, p_installation_id, p_repository_id, true, 'RECEIVED')
  on conflict (delivery_id) do nothing;

  -- Serialize retries for the same delivery, including partially persisted legacy deliveries.
  select d.status into strict v_delivery_status
  from orbit_private.github_webhook_deliveries d
  where d.delivery_id = p_delivery_id
  for update;

  if v_delivery_status = 'QUEUED' then
    return 'duplicate';
  end if;

  if not exists (select 1 from orbit_private.github_sync_jobs j where j.dedup_key = p_dedup_key) then
    insert into orbit_private.github_sync_jobs (job_type, dedup_key, state, payload)
    values (
      p_job_type, p_dedup_key, 'QUEUED',
      jsonb_build_object('delivery_id', p_delivery_id, 'event_name', p_event_name,
        'action', p_action, 'github_installation_id', p_installation_id,
        'github_repository_id', p_repository_id)
    );
    v_job_inserted := true;
  end if;

  update orbit_private.github_webhook_deliveries
  set status = 'QUEUED' where delivery_id = p_delivery_id;
  return case when v_job_inserted then 'inserted' else 'duplicate' end;
end;
$$;

revoke all on function public.orbit_github_create_state(text, uuid, text, text, uuid, text, timestamptz) from public, anon, authenticated;
revoke all on function public.orbit_github_find_state(text, uuid, boolean) from public, anon, authenticated;
revoke all on function public.orbit_github_consume_state(text, uuid, boolean, timestamptz) from public, anon, authenticated;
revoke all on function public.orbit_github_enqueue_webhook(text, text, text, bigint, bigint, text, text) from public, anon, authenticated;
grant execute on function public.orbit_github_create_state(text, uuid, text, text, uuid, text, timestamptz) to service_role;
grant execute on function public.orbit_github_find_state(text, uuid, boolean) to service_role;
grant execute on function public.orbit_github_consume_state(text, uuid, boolean, timestamptz) to service_role;
grant execute on function public.orbit_github_enqueue_webhook(text, text, text, bigint, bigint, text, text) to service_role;


-- =============================================================================
-- MIGRATION 0014 | security_hardening
-- =============================================================================

-- Orbit Security Hardening — Migration 0014 (Additive Corrective Migration)
-- Preserves existing migration history (0001..0013) without destructive rewrites.
-- Safe and idempotent on both fresh installs (0001..0014) and upgrades from 0001..0013.
-- Keeps orbit_private strictly outside publicly exposed PostgREST schemas.


-- ============================================================================
-- 1. Idempotent backfill & hardened signup trigger (DB-09)
-- ============================================================================
create or replace function orbit_private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_raw_display text;
  v_display text;
begin
  v_raw_display := coalesce(
    nullif(trim(coalesce(new.raw_user_meta_data ->> 'display_name', '')), ''),
    nullif(trim(split_part(coalesce(new.email, ''), '@', 1)), ''),
    'Orbit Developer'
  );
  v_display := left(v_raw_display, 80);
  if char_length(v_display) < 1 then
    v_display := 'Orbit Developer';
  end if;

  insert into public.profiles (id, display_name, account_status)
  values (new.id, v_display, 'ACTIVE')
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

revoke all on function orbit_private.handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function orbit_private.handle_new_user();

-- Backfill any pre-existing auth.users rows safely (idempotent).
insert into public.profiles (id, display_name, account_status)
select
  u.id,
  left(coalesce(
    nullif(trim(coalesce(u.raw_user_meta_data ->> 'display_name', '')), ''),
    nullif(trim(split_part(coalesce(u.email, ''), '@', 1)), ''),
    'Orbit Developer'
  ), 80),
  'ACTIVE'
from auth.users u
on conflict (id) do nothing;

insert into public.user_preferences (user_id)
select u.id from auth.users u
on conflict (user_id) do nothing;

insert into public.notification_preferences (user_id)
select u.id from auth.users u
on conflict (user_id) do nothing;

insert into public.sync_preferences (user_id)
select u.id from auth.users u
on conflict (user_id) do nothing;

-- ============================================================================
-- 2. Non-recursive workspace authorization helpers (DB-01)
-- Breaks the circular RLS dependency between public.workspaces and
-- public.workspace_members (eliminates PostgreSQL 42P17 infinite recursion).
-- ============================================================================
create or replace function orbit_private.is_workspace_member(p_workspace_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.workspace_members wm
    where wm.workspace_id = p_workspace_id
      and wm.user_id = p_user_id
  );
$$;

create or replace function orbit_private.user_can_read_workspace(p_workspace_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.workspaces w
    where w.id = p_workspace_id
      and (
        w.owner_user_id = p_user_id
        or (
          w.organization_id is not null
          and w.visibility = 'organization'
          and orbit_private.is_org_member(w.organization_id, p_user_id)
        )
        or orbit_private.is_workspace_member(w.id, p_user_id)
      )
  );
$$;

create or replace function orbit_private.user_can_manage_workspace(p_workspace_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.workspaces w
    where w.id = p_workspace_id
      and (
        w.owner_user_id = p_user_id
        or (
          w.organization_id is not null
          and orbit_private.has_org_role(
            w.organization_id,
            p_user_id,
            array['OWNER', 'ADMIN']::public.orbit_role[]
          )
        )
      )
  );
$$;

create or replace function orbit_private.user_can_view_workspace_roster(p_workspace_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.workspaces w
    where w.id = p_workspace_id
      and (
        w.owner_user_id = p_user_id
        or (
          w.organization_id is not null
          and orbit_private.is_org_member(w.organization_id, p_user_id)
        )
      )
  );
$$;

revoke all on function orbit_private.is_workspace_member(uuid, uuid) from public, anon;
revoke all on function orbit_private.user_can_read_workspace(uuid, uuid) from public, anon;
revoke all on function orbit_private.user_can_manage_workspace(uuid, uuid) from public, anon;
revoke all on function orbit_private.user_can_view_workspace_roster(uuid, uuid) from public, anon;
grant execute on function orbit_private.is_workspace_member(uuid, uuid) to authenticated, service_role;
grant execute on function orbit_private.user_can_read_workspace(uuid, uuid) to authenticated, service_role;
grant execute on function orbit_private.user_can_manage_workspace(uuid, uuid) to authenticated, service_role;
grant execute on function orbit_private.user_can_view_workspace_roster(uuid, uuid) to authenticated, service_role;

drop policy if exists workspaces_select on public.workspaces;
create policy workspaces_select on public.workspaces for select to authenticated using (
  owner_user_id = (select auth.uid())
  or (
    organization_id is not null
    and visibility = 'organization'
    and orbit_private.is_org_member(organization_id, (select auth.uid()))
  )
  or orbit_private.is_workspace_member(id, (select auth.uid()))
);

drop policy if exists workspace_members_select on public.workspace_members;
create policy workspace_members_select on public.workspace_members for select to authenticated using (
  user_id = (select auth.uid())
  or orbit_private.user_can_view_workspace_roster(workspace_id, (select auth.uid()))
);

drop policy if exists workspace_members_manage on public.workspace_members;
create policy workspace_members_manage on public.workspace_members for all to authenticated using (
  orbit_private.user_can_manage_workspace(workspace_id, (select auth.uid()))
) with check (
  orbit_private.user_can_manage_workspace(workspace_id, (select auth.uid()))
);

-- ============================================================================
-- 3. Protected column guards: profiles, notifications, exports, invitations (DB-02, DB-10, DB-13)
-- ============================================================================
create or replace function orbit_private.guard_profile_protected_columns()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Enforce safe defaults & block direct client modification of account_status / identity / timestamps.
  if auth.role() in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      if new.account_status <> 'ACTIVE' then
        raise exception 'Cannot set account_status directly on insert' using errcode = '42501';
      end if;
    elsif tg_op = 'UPDATE' then
      if new.id <> old.id
         or new.account_status <> old.account_status
         or new.created_at <> old.created_at then
        raise exception 'Protected profile columns cannot be modified by the user' using errcode = '42501';
      end if;
    end if;
  end if;
  return new;
end;
$$;

revoke all on function orbit_private.guard_profile_protected_columns() from public, anon, authenticated;

drop trigger if exists trg_guard_profile_protected_columns on public.profiles;
create trigger trg_guard_profile_protected_columns
  before insert or update on public.profiles
  for each row execute function orbit_private.guard_profile_protected_columns();

create or replace function orbit_private.guard_notification_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.role() in ('authenticated', 'anon') then
    if new.id <> old.id
       or new.user_id <> old.user_id
       or new.organization_id is distinct from old.organization_id
       or new.category <> old.category
       or new.title <> old.title
       or new.body <> old.body
       or new.created_at <> old.created_at then
      raise exception 'Only read_at may be updated on notifications' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

revoke all on function orbit_private.guard_notification_update() from public, anon, authenticated;

drop trigger if exists trg_guard_notification_update on public.notifications;
create trigger trg_guard_notification_update
  before update on public.notifications
  for each row execute function orbit_private.guard_notification_update();

drop policy if exists exports_insert_self on public.account_export_requests;
create policy exports_insert_self on public.account_export_requests for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and status = 'PENDING'
    and storage_path is null
    and expires_at is null
  );

create or replace function orbit_private.guard_org_invitation_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.role() in ('authenticated', 'anon') then
    if new.id <> old.id
       or new.organization_id <> old.organization_id
       or new.email <> old.email
       or new.role <> old.role
       or new.token_hash <> old.token_hash
       or new.invited_by <> old.invited_by
       or new.accepted_by is distinct from old.accepted_by
       or new.accepted_at is distinct from old.accepted_at
       or new.status not in ('PENDING', 'REVOKED', 'EXPIRED') then
      raise exception 'Protected invitation columns cannot be modified directly' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

revoke all on function orbit_private.guard_org_invitation_update() from public, anon, authenticated;

drop trigger if exists trg_guard_org_invitation_update on public.organization_invitations;
create trigger trg_guard_org_invitation_update
  before update on public.organization_invitations
  for each row execute function orbit_private.guard_org_invitation_update();

-- ============================================================================
-- 4. Organization owner protection & race-safe sole-owner locking (DB-04, DB-05)
-- ============================================================================
create or replace function orbit_private.prevent_sole_owner_removal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_remaining_owners integer;
  v_org_exists boolean;
begin
  if (old.role = 'OWNER' and old.status = 'ACTIVE') and
     (tg_op = 'DELETE' or new.role <> 'OWNER' or new.status <> 'ACTIVE') then
    -- Lock the parent organization row to serialize concurrent demote/delete calls (prevents TOCTOU).
    select exists (
      select 1 from public.organizations where id = old.organization_id for update
    ) into v_org_exists;

    if not v_org_exists then
      return case when tg_op = 'DELETE' then old else new end;
    end if;

    select count(*) into v_remaining_owners
    from public.organization_members
    where organization_id = old.organization_id
      and role = 'OWNER'
      and status = 'ACTIVE'
      and user_id <> old.user_id;

    if v_remaining_owners = 0 then
      raise exception 'Cannot remove, suspend, or demote the sole active organization owner.';
    end if;
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

revoke all on function orbit_private.prevent_sole_owner_removal() from public, anon, authenticated;

create or replace function public.transfer_organization_ownership(
  p_organization_id uuid,
  p_new_owner_user_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  -- Lock organization row to serialize concurrent ownership transfers.
  perform 1 from public.organizations where id = p_organization_id for update;
  if not found then
    raise exception 'Organization not found';
  end if;

  if not orbit_private.has_org_role(p_organization_id, v_uid, array['OWNER']::public.orbit_role[]) then
    raise exception 'Only an active owner may transfer ownership';
  end if;

  if not orbit_private.is_org_member(p_organization_id, p_new_owner_user_id) then
    raise exception 'Target user must be an active member of the organization';
  end if;

  update public.organization_members
  set role = 'OWNER'
  where organization_id = p_organization_id and user_id = p_new_owner_user_id;

  update public.organization_members
  set role = 'ADMIN'
  where organization_id = p_organization_id and user_id = v_uid and user_id <> p_new_owner_user_id;

  insert into public.audit_logs (actor_user_id, organization_id, event_type, target_type, target_id, metadata)
  values (
    v_uid,
    p_organization_id,
    'organization.ownership_transferred',
    'organization',
    p_organization_id::text,
    jsonb_build_object('newOwnerUserId', p_new_owner_user_id)
  );

  return true;
end;
$$;

revoke all on function public.transfer_organization_ownership(uuid, uuid) from public, anon;
grant execute on function public.transfer_organization_ownership(uuid, uuid) to authenticated, service_role;

-- Prevent ADMINs from updating or deleting OWNER rows (only OWNER may manage OWNER rows).
drop policy if exists org_members_update_admin on public.organization_members;
create policy org_members_update_admin on public.organization_members for update to authenticated
  using (
    orbit_private.has_org_role(organization_id, (select auth.uid()), array['OWNER']::public.orbit_role[])
    or (
      role <> 'OWNER'
      and orbit_private.has_org_role(organization_id, (select auth.uid()), array['ADMIN']::public.orbit_role[])
    )
  )
  with check (
    orbit_private.has_org_role(organization_id, (select auth.uid()), array['OWNER']::public.orbit_role[])
    or (
      role <> 'OWNER'
      and orbit_private.has_org_role(organization_id, (select auth.uid()), array['ADMIN']::public.orbit_role[])
    )
  );

drop policy if exists org_members_delete_admin_or_self on public.organization_members;
create policy org_members_delete_admin_or_self on public.organization_members for delete to authenticated
  using (
    user_id = (select auth.uid())
    or orbit_private.has_org_role(organization_id, (select auth.uid()), array['OWNER']::public.orbit_role[])
    or (
      role <> 'OWNER'
      and orbit_private.has_org_role(organization_id, (select auth.uid()), array['ADMIN']::public.orbit_role[])
    )
  );

-- ============================================================================
-- 5. Workspace & cloud project cross-tenant transfer protection (DB-06)
-- ============================================================================
create or replace function orbit_private.guard_workspace_ownership()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.role() in ('authenticated', 'anon') then
    if new.owner_user_id <> old.owner_user_id then
      raise exception 'Workspace owner_user_id cannot be reassigned directly' using errcode = '42501';
    end if;
    if new.organization_id is distinct from old.organization_id then
      raise exception 'Workspace organization_id cannot be transferred directly' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

revoke all on function orbit_private.guard_workspace_ownership() from public, anon, authenticated;

drop trigger if exists trg_guard_workspace_ownership on public.workspaces;
create trigger trg_guard_workspace_ownership
  before update on public.workspaces
  for each row execute function orbit_private.guard_workspace_ownership();

create or replace function orbit_private.guard_cloud_project_ownership()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ws_org_id uuid;
begin
  select w.organization_id into v_ws_org_id
  from public.workspaces w
  where w.id = new.workspace_id;

  if new.organization_id is distinct from v_ws_org_id then
    raise exception 'Project organization_id must match parent workspace organization_id' using errcode = '42501';
  end if;

  if tg_op = 'UPDATE' and auth.role() in ('authenticated', 'anon') then
    if new.owner_user_id <> old.owner_user_id
       or new.workspace_id <> old.workspace_id
       or new.organization_id is distinct from old.organization_id then
      raise exception 'Project ownership and workspace binding cannot be transferred directly' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

revoke all on function orbit_private.guard_cloud_project_ownership() from public, anon, authenticated;

drop trigger if exists trg_guard_cloud_project_ownership on public.cloud_projects;
create trigger trg_guard_cloud_project_ownership
  before insert or update on public.cloud_projects
  for each row execute function orbit_private.guard_cloud_project_ownership();

drop policy if exists cloud_projects_update on public.cloud_projects;
create policy cloud_projects_update on public.cloud_projects for update to authenticated
  using (
    owner_user_id = (select auth.uid())
    or (organization_id is not null and orbit_private.has_org_role(organization_id, (select auth.uid()), array['OWNER','ADMIN']::public.orbit_role[]))
  )
  with check (
    owner_user_id = (select auth.uid())
    or (organization_id is not null and orbit_private.has_org_role(organization_id, (select auth.uid()), array['OWNER','ADMIN']::public.orbit_role[]))
  );

-- ============================================================================
-- 6. Operator enrollment & privileged function grant hardening (DB-03, DB-07, DB-12)
-- ============================================================================
alter table orbit_private.instance_state enable row level security;
alter table orbit_private.instance_operators enable row level security;
alter table orbit_private.operator_enrollment_tokens enable row level security;

revoke all on function orbit_private.claim_initial_operator(text, text, uuid) from public, anon, authenticated;
grant execute on function orbit_private.claim_initial_operator(text, text, uuid) to service_role;

revoke all on function orbit_private.is_instance_operator(uuid) from public, anon;
grant execute on function orbit_private.is_instance_operator(uuid) to authenticated, service_role;

revoke all on function orbit_private.claim_github_sync_jobs(text, integer, integer) from public, anon, authenticated;
grant execute on function orbit_private.claim_github_sync_jobs(text, integer, integer) to service_role;

revoke all on function orbit_private.claim_workspace_jobs(text, integer, integer) from public, anon, authenticated;
grant execute on function orbit_private.claim_workspace_jobs(text, integer, integer) to service_role;

revoke all on function orbit_private.claim_build_requests(text, integer) from public, anon, authenticated;
grant execute on function orbit_private.claim_build_requests(text, integer) to service_role;

revoke all on function public.create_organization_with_owner(text, text, text) from public, anon;
grant execute on function public.create_organization_with_owner(text, text, text) to authenticated, service_role;

revoke all on function public.accept_organization_invitation(text) from public, anon;
grant execute on function public.accept_organization_invitation(text) to authenticated, service_role;

revoke all on function public.am_i_instance_operator() from public, anon;
grant execute on function public.am_i_instance_operator() to authenticated, service_role;

revoke all on function public.am_i_platform_finance_admin() from public, anon;
grant execute on function public.am_i_platform_finance_admin() to authenticated, service_role;

-- ============================================================================
-- 7. Billing private-table RLS & owner-scoped reads (DB-08)
-- ============================================================================
alter table orbit_private.platform_finance_admins enable row level security;
alter table orbit_private.payment_webhook_inbox enable row level security;

revoke all on orbit_private.platform_finance_admins from public, anon, authenticated;
revoke all on orbit_private.payment_webhook_inbox from public, anon, authenticated;

drop policy if exists billing_accounts_owner_select on public.billing_accounts;
create policy billing_accounts_owner_select on public.billing_accounts
  for select to authenticated
  using (
    public.am_i_platform_finance_admin()
    or orbit_private.has_org_role(organization_id, (select auth.uid()), array['OWNER']::public.orbit_role[])
  );

drop policy if exists org_subscriptions_owner_select on public.organization_subscriptions;
create policy org_subscriptions_owner_select on public.organization_subscriptions
  for select to authenticated
  using (
    public.am_i_platform_finance_admin()
    or orbit_private.has_org_role(organization_id, (select auth.uid()), array['OWNER']::public.orbit_role[])
  );

-- ============================================================================
-- 8. Personal Access Token service_role-only RPCs (DB-11)
-- Eliminates the remaining direct PostgREST access to orbit_private from /api/v1/tokens.
-- ============================================================================
create or replace function public.orbit_create_personal_access_token(
  p_user_id uuid,
  p_name text,
  p_token_prefix text,
  p_token_hash text,
  p_scopes text[],
  p_expires_at timestamptz
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row orbit_private.personal_access_tokens;
begin
  if p_expires_at <= now() then
    raise exception 'Token expiry must be in the future' using errcode = '22023';
  end if;

  insert into orbit_private.personal_access_tokens (
    user_id, name, token_prefix, token_hash, scopes, expires_at
  )
  values (
    p_user_id, p_name, p_token_prefix, p_token_hash, p_scopes, p_expires_at
  )
  returning * into v_row;

  return jsonb_build_object(
    'id', v_row.id,
    'name', v_row.name,
    'token_prefix', v_row.token_prefix,
    'scopes', v_row.scopes,
    'expires_at', v_row.expires_at,
    'created_at', v_row.created_at
  );
end;
$$;

create or replace function public.orbit_revoke_personal_access_token(
  p_user_id uuid,
  p_token_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row orbit_private.personal_access_tokens;
begin
  update orbit_private.personal_access_tokens
  set revoked_at = now()
  where id = p_token_id
    and user_id = p_user_id
  returning * into v_row;

  if not found then
    return null;
  end if;

  return jsonb_build_object(
    'id', v_row.id,
    'name', v_row.name,
    'token_prefix', v_row.token_prefix,
    'revoked_at', v_row.revoked_at
  );
end;
$$;

revoke all on function public.orbit_create_personal_access_token(uuid, text, text, text, text[], timestamptz) from public, anon, authenticated;
revoke all on function public.orbit_revoke_personal_access_token(uuid, uuid) from public, anon, authenticated;
grant execute on function public.orbit_create_personal_access_token(uuid, text, text, text, text[], timestamptz) to service_role;
grant execute on function public.orbit_revoke_personal_access_token(uuid, uuid) to service_role;

-- ============================================================================
-- 9. Personal GitHub binding dedup index (DB-14) & strict UUID storage regex (DB-15)
-- ============================================================================
create unique index if not exists idx_gh_bindings_personal_unique
  on public.github_installation_bindings (installation_id, user_id)
  where organization_id is null;

drop policy if exists org_assets_select on storage.objects;
create policy org_assets_select on storage.objects for select to authenticated
  using (
    bucket_id = 'organization-assets'
    and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and orbit_private.is_org_member(((storage.foldername(name))[1])::uuid, (select auth.uid()))
  );

drop policy if exists org_assets_write on storage.objects;
create policy org_assets_write on storage.objects for insert to authenticated
  with check (
    bucket_id = 'organization-assets'
    and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and orbit_private.has_org_role(((storage.foldername(name))[1])::uuid, (select auth.uid()), array['OWNER','ADMIN']::public.orbit_role[])
  );

drop policy if exists org_assets_delete on storage.objects;
create policy org_assets_delete on storage.objects for delete to authenticated
  using (
    bucket_id = 'organization-assets'
    and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and orbit_private.has_org_role(((storage.foldername(name))[1])::uuid, (select auth.uid()), array['OWNER','ADMIN']::public.orbit_role[])
  );


commit;

-- LOCAL-ONLY APPENDIX (disabled; copy and uncomment only for disposable testing)

-- Run against a disposable local Supabase database after applying migrations.
-- All test rows are rolled back.
begin;
do $$
declare
  v_delivery text := 'orbit-rpc-test-' || gen_random_uuid()::text;
  v_key text := 'push:none:none:' || v_delivery;
  v_bad_delivery text := 'orbit-rpc-invalid-' || gen_random_uuid()::text;
  v_user_id uuid := gen_random_uuid();
  v_other_user_id uuid := gen_random_uuid();
  v_state_hash text := repeat('a', 64);
  v_expired_hash text := repeat('b', 64);
  v_install_hash text := repeat('c', 64);
  v_org_id uuid := gen_random_uuid();
  v_result text;
begin
  -- 1. Privilege checks for ALL four RPCs: only service_role may execute.
  if has_function_privilege('anon', 'public.orbit_github_create_state(text,uuid,text,text,uuid,text,timestamptz)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.orbit_github_create_state(text,uuid,text,text,uuid,text,timestamptz)', 'EXECUTE')
     or not has_function_privilege('service_role', 'public.orbit_github_create_state(text,uuid,text,text,uuid,text,timestamptz)', 'EXECUTE') then
    raise exception 'create_state RPC privilege regression';
  end if;
  if has_function_privilege('anon', 'public.orbit_github_find_state(text,uuid,boolean)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.orbit_github_find_state(text,uuid,boolean)', 'EXECUTE')
     or not has_function_privilege('service_role', 'public.orbit_github_find_state(text,uuid,boolean)', 'EXECUTE') then
    raise exception 'find_state RPC privilege regression';
  end if;
  if has_function_privilege('anon', 'public.orbit_github_consume_state(text,uuid,boolean,timestamptz)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.orbit_github_consume_state(text,uuid,boolean,timestamptz)', 'EXECUTE')
     or not has_function_privilege('service_role', 'public.orbit_github_consume_state(text,uuid,boolean,timestamptz)', 'EXECUTE') then
    raise exception 'consume_state RPC privilege regression';
  end if;
  if has_function_privilege('anon', 'public.orbit_github_enqueue_webhook(text,text,text,bigint,bigint,text,text)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.orbit_github_enqueue_webhook(text,text,text,bigint,bigint,text,text)', 'EXECUTE')
     or not has_function_privilege('service_role', 'public.orbit_github_enqueue_webhook(text,text,text,bigint,bigint,text,text)', 'EXECUTE') then
    raise exception 'enqueue_webhook RPC privilege regression';
  end if;

  -- 2. Webhook persistence, deduplication, invalid job rejection, and rollback.
  v_result := public.orbit_github_enqueue_webhook(v_delivery, 'push', null, null, null, 'BRANCH_REFRESH', v_key);
  if v_result <> 'inserted' then raise exception 'First delivery not enqueued'; end if;
  v_result := public.orbit_github_enqueue_webhook(v_delivery, 'push', null, null, null, 'BRANCH_REFRESH', v_key);
  if v_result <> 'duplicate' then raise exception 'Duplicate delivery accepted as new'; end if;
  if (select count(*) from orbit_private.github_sync_jobs where dedup_key = v_key) <> 1 then
    raise exception 'Expected exactly one job';
  end if;

  begin
    perform public.orbit_github_enqueue_webhook(v_bad_delivery, 'push', null, null, null, 'INVALID_JOB', v_bad_delivery);
    raise exception 'Invalid job unexpectedly accepted';
  exception when check_violation then
    null;
  end;
  if exists (select 1 from orbit_private.github_webhook_deliveries where delivery_id = v_bad_delivery) then
    raise exception 'Failed enqueue left a delivery behind';
  end if;

  -- 3. OAuth state lifecycle: cross-tenant org rejection, operation separation, expiry, replay.
  insert into auth.users (id, email) values (v_user_id, v_user_id::text || '@orbit-verify.local');
  insert into auth.users (id, email) values (v_other_user_id, v_other_user_id::text || '@orbit-verify.local');
  insert into public.organizations (id, name, slug, created_by)
  values (v_org_id, 'Orbit Verify Org', 'orbit-verify-' || replace(v_org_id::text, '-', ''), v_user_id);

  begin
    perform public.orbit_github_create_state(
      repeat('d', 64), v_other_user_id, 'sess-cross', 'connect_account', v_org_id, '/app/github', now() + interval '10 minutes'
    );
    raise exception 'Cross-tenant org state unexpectedly accepted';
  exception when insufficient_privilege then
    null;
  end;

  perform public.orbit_github_create_state(
    v_state_hash, v_user_id, 'sess-ok', 'connect_account', null, '/app/github', now() + interval '10 minutes'
  );
  perform public.orbit_github_create_state(
    v_install_hash, v_user_id, 'sess-inst', 'install_app', null, '/app/github/installations', now() + interval '10 minutes'
  );
  perform public.orbit_github_create_state(
    v_expired_hash, v_user_id, 'sess-exp', 'connect_account', null, '/app/github', now() - interval '1 minute'
  );

  -- Cross-user and cross-operation lookups must return null / false.
  if public.orbit_github_find_state(v_state_hash, v_other_user_id, false) is not null then
    raise exception 'Cross-user state lookup unexpectedly returned a row';
  end if;
  if public.orbit_github_find_state(v_state_hash, v_user_id, true) is not null then
    raise exception 'Account connect state unexpectedly matched install_app lookup';
  end if;
  if public.orbit_github_consume_state(v_install_hash, v_user_id, false, now()) then
    raise exception 'install_app state unexpectedly consumed as account connect';
  end if;
  if public.orbit_github_consume_state(v_expired_hash, v_user_id, false, now()) then
    raise exception 'Expired state unexpectedly consumed';
  end if;

  -- Single-use consume succeeds once, replay fails.
  if not public.orbit_github_consume_state(v_state_hash, v_user_id, false, now()) then
    raise exception 'Valid state failed to consume';
  end if;
  if public.orbit_github_consume_state(v_state_hash, v_user_id, false, now()) then
    raise exception 'Replayed state unexpectedly consumed';
  end if;
end;
$$;
rollback;

-- Orbit Phase 08 — Local-Only Seed Marker
-- Intentionally contains NO hardcoded users, passwords, or production data.
-- To seed test users locally once Docker + Supabase CLI are installed, run:
--   supabase start && supabase db reset
-- and create test accounts via Supabase Studio (http://127.0.0.1:54323) or the Auth API.

select 'orbit-local seed ready (no hardcoded credentials inserted)' as status;
