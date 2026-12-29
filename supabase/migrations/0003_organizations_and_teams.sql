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
