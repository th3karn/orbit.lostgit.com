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
