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
