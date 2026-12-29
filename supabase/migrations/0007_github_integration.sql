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
