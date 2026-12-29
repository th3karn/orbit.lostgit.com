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
