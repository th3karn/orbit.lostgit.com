-- Orbit Recovery Fix 05 — Migration 0017: Repository-Level Authorization, Active Webhook Dedup,
-- and Fenced Sync Worker RPCs.
--
-- PURPOSE:
--   1. Enforces repository-level access intersection for private GitHub repositories so an
--      installation-level binding alone never leaks every private repository on an installation.
--   2. Fixes orbit_github_enqueue_webhook() so historical completed/failed jobs do not block
--      legitimate future synchronizations for the same dedup key.
--   3. Exposes narrow, fenced service_role-only worker RPCs (claim/complete/fail/heartbeat) and
--      a non-sensitive worker status readout.

begin;

-- 1. Repository-level user visibility grant table (intersection of GitHub user + installation access).
create table if not exists public.github_user_repository_access (
  user_id uuid not null references auth.users(id) on delete cascade,
  repository_id uuid not null references public.github_repositories(id) on delete cascade,
  installation_id uuid not null references public.github_installations(id) on delete cascade,
  status text not null default 'ACTIVE' check (status in ('ACTIVE', 'REVOKED')),
  permission_level text not null default 'read' check (permission_level in ('read', 'write', 'admin')),
  verified_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '24 hours'),
  updated_at timestamptz not null default now(),
  primary key (user_id, repository_id)
);

create index if not exists idx_gh_user_repo_access_repo
  on public.github_user_repository_access(repository_id, status);

create trigger trg_gh_user_repo_access_updated_at
  before update on public.github_user_repository_access
  for each row execute function public.set_updated_at();

alter table public.github_user_repository_access enable row level security;
revoke all on table public.github_user_repository_access from public, anon;
grant select on table public.github_user_repository_access to authenticated;
grant select, insert, update on table public.github_user_repository_access to service_role;

drop policy if exists gh_user_repo_access_select_self on public.github_user_repository_access;
create policy gh_user_repo_access_select_self on public.github_user_repository_access
  for select to authenticated using (user_id = (select auth.uid()));

-- 2. Strict intersection helper:
--    active installation + selected repo + active Orbit binding + (for private repos) fresh user access grant.
create or replace function orbit_private.user_can_read_gh_repository(
  p_repository_id uuid,
  p_user_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.github_repositories r
    join public.github_installations i on i.id = r.installation_id
    join public.github_installation_repositories ir
      on ir.installation_id = r.installation_id and ir.repository_id = r.id
    where r.id = p_repository_id
      and r.connection_status = 'ACTIVE'
      and i.status = 'ACTIVE'
      and ir.access_status = 'SELECTED'
      and orbit_private.user_has_gh_installation(r.installation_id, p_user_id)
      and (
        r.visibility = 'public'
        or exists (
          select 1
          from public.github_user_repository_access ura
          where ura.repository_id = r.id
            and ura.user_id = p_user_id
            and ura.installation_id = r.installation_id
            and ura.status = 'ACTIVE'
            and ura.expires_at > now()
        )
      )
  );
$$;

revoke all on function orbit_private.user_can_read_gh_repository(uuid, uuid) from public, anon;
grant execute on function orbit_private.user_can_read_gh_repository(uuid, uuid) to authenticated, service_role;

-- Harden dependent GitHub RLS policies to enforce repository-level intersection.
drop policy if exists gh_repos_select_bound on public.github_repositories;
create policy gh_repos_select_bound on public.github_repositories
  for select to authenticated using (orbit_private.user_can_read_gh_repository(id, (select auth.uid())));

drop policy if exists gh_branches_select_bound on public.github_repository_branches;
create policy gh_branches_select_bound on public.github_repository_branches
  for select to authenticated using (orbit_private.user_can_read_gh_repository(repository_id, (select auth.uid())));

drop policy if exists gh_imports_select_scoped on public.github_repository_imports;
create policy gh_imports_select_scoped on public.github_repository_imports
  for select to authenticated using (
    orbit_private.user_can_read_gh_repository(repository_id, (select auth.uid()))
    and (
      imported_by = (select auth.uid())
      or (organization_id is not null and orbit_private.is_org_member(organization_id, (select auth.uid())))
    )
  );

drop policy if exists gh_analysis_select_bound on public.github_repository_analysis;
create policy gh_analysis_select_bound on public.github_repository_analysis
  for select to authenticated using (orbit_private.user_can_read_gh_repository(repository_id, (select auth.uid())));

drop policy if exists gh_deps_select_bound on public.github_repository_dependencies;
create policy gh_deps_select_bound on public.github_repository_dependencies
  for select to authenticated using (orbit_private.user_can_read_gh_repository(repository_id, (select auth.uid())));

-- 3. Fix webhook enqueue deduplication: only coalesce with ACTIVE jobs, not historical COMPLETED/FAILED/DEAD_LETTER.
create or replace function public.orbit_github_enqueue_webhook(
  p_delivery_id text,
  p_event_name text,
  p_action text,
  p_installation_id bigint,
  p_repository_id bigint,
  p_job_type text,
  p_dedup_key text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_delivery_status text;
  v_job_inserted boolean := false;
begin
  insert into orbit_private.github_webhook_deliveries
    (delivery_id, event_name, action, github_installation_id, github_repository_id, signature_verified, status)
  values
    (p_delivery_id, p_event_name, p_action, p_installation_id, p_repository_id, true, 'RECEIVED')
  on conflict (delivery_id) do nothing;

  select d.status into strict v_delivery_status
  from orbit_private.github_webhook_deliveries d
  where d.delivery_id = p_delivery_id
  for update;

  if v_delivery_status = 'QUEUED' then
    return 'duplicate';
  end if;

  -- Match idx_gh_jobs_active_dedup: completed/failed/dead-letter history must not block future syncs.
  if not exists (
    select 1
    from orbit_private.github_sync_jobs j
    where j.dedup_key = p_dedup_key
      and j.state in ('QUEUED', 'CLAIMED', 'RUNNING', 'RETRY_SCHEDULED')
  ) then
    insert into orbit_private.github_sync_jobs (job_type, dedup_key, state, payload)
    values (
      p_job_type,
      p_dedup_key,
      'QUEUED',
      jsonb_build_object(
        'delivery_id', p_delivery_id,
        'event_name', p_event_name,
        'action', p_action,
        'github_installation_id', p_installation_id,
        'github_repository_id', p_repository_id
      )
    )
    on conflict (dedup_key)
      where dedup_key is not null and state in ('QUEUED', 'CLAIMED', 'RUNNING', 'RETRY_SCHEDULED')
      do nothing;
    get diagnostics v_job_inserted = row_count;
  end if;

  update orbit_private.github_webhook_deliveries
  set status = 'QUEUED'
  where delivery_id = p_delivery_id;

  return case when v_job_inserted then 'inserted' else 'duplicate' end;
end;
$$;

revoke all on function public.orbit_github_enqueue_webhook(text, text, text, bigint, bigint, text, text) from public, anon, authenticated;
grant execute on function public.orbit_github_enqueue_webhook(text, text, text, bigint, bigint, text, text) to service_role;

-- 4. Worker heartbeat table (private) + fenced sync job RPCs (service_role only).
create table if not exists orbit_private.github_worker_heartbeats (
  worker_id text primary key check (char_length(worker_id) between 1 and 128),
  last_heartbeat_at timestamptz not null default now(),
  jobs_processed bigint not null default 0,
  jobs_failed bigint not null default 0,
  updated_at timestamptz not null default now()
);

alter table orbit_private.github_worker_heartbeats enable row level security;
revoke all on table orbit_private.github_worker_heartbeats from public, anon, authenticated;

create or replace function public.orbit_github_claim_sync_jobs(
  p_worker_id text,
  p_limit integer default 10,
  p_lease_seconds integer default 120
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_jobs jsonb;
begin
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', j.id,
    'jobType', j.job_type,
    'state', j.state,
    'attempt', j.attempt,
    'maxAttempts', j.max_attempts,
    'leaseExpiresAt', j.lease_expires_at,
    'payload', j.payload
  )), '[]'::jsonb)
  into v_jobs
  from orbit_private.claim_github_sync_jobs(p_worker_id, p_limit, p_lease_seconds) j;

  return v_jobs;
end;
$$;

-- Fenced completion: only succeeds if caller still owns the claim AND attempt matches.
create or replace function public.orbit_github_complete_sync_job(
  p_job_id uuid,
  p_worker_id text,
  p_attempt integer
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update orbit_private.github_sync_jobs
  set state = 'COMPLETED',
      lease_expires_at = null,
      last_error = null,
      updated_at = now()
  where id = p_job_id
    and worker_id = p_worker_id
    and attempt = p_attempt
    and state in ('CLAIMED', 'RUNNING');
  return found;
end;
$$;

-- Fenced failure/retry/dead-letter transition: rejects stale workers after lease loss.
create or replace function public.orbit_github_fail_sync_job(
  p_job_id uuid,
  p_worker_id text,
  p_attempt integer,
  p_next_state text,
  p_run_after timestamptz,
  p_last_error text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_next_state not in ('RETRY_SCHEDULED', 'DEAD_LETTER', 'FAILED') then
    raise exception 'Invalid failure transition state' using errcode = '22023';
  end if;

  update orbit_private.github_sync_jobs
  set state = p_next_state,
      run_after = coalesce(p_run_after, now()),
      lease_expires_at = null,
      last_error = left(coalesce(p_last_error, 'Sync job failed'), 500),
      updated_at = now()
  where id = p_job_id
    and worker_id = p_worker_id
    and attempt = p_attempt
    and state in ('CLAIMED', 'RUNNING');
  return found;
end;
$$;

create or replace function public.orbit_github_heartbeat_worker(
  p_worker_id text,
  p_jobs_processed integer default 0,
  p_jobs_failed integer default 0
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into orbit_private.github_worker_heartbeats (worker_id, last_heartbeat_at, jobs_processed, jobs_failed, updated_at)
  values (p_worker_id, now(), greatest(0, p_jobs_processed), greatest(0, p_jobs_failed), now())
  on conflict (worker_id) do update
    set last_heartbeat_at = now(),
        jobs_processed = orbit_private.github_worker_heartbeats.jobs_processed + greatest(0, excluded.jobs_processed),
        jobs_failed = orbit_private.github_worker_heartbeats.jobs_failed + greatest(0, excluded.jobs_failed),
        updated_at = now();
end;
$$;

create or replace function public.orbit_github_worker_status()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'lastHeartbeatAt', (select max(last_heartbeat_at) from orbit_private.github_worker_heartbeats),
    'queuedCount', (select count(*) from orbit_private.github_sync_jobs where state = 'QUEUED'),
    'retryScheduledCount', (select count(*) from orbit_private.github_sync_jobs where state = 'RETRY_SCHEDULED'),
    'deadLetterCount', (select count(*) from orbit_private.github_sync_jobs where state = 'DEAD_LETTER')
  );
$$;

revoke all on function public.orbit_github_claim_sync_jobs(text, integer, integer) from public, anon, authenticated;
revoke all on function public.orbit_github_complete_sync_job(uuid, text, integer) from public, anon, authenticated;
revoke all on function public.orbit_github_fail_sync_job(uuid, text, integer, text, timestamptz, text) from public, anon, authenticated;
revoke all on function public.orbit_github_heartbeat_worker(text, integer, integer) from public, anon, authenticated;
revoke all on function public.orbit_github_worker_status() from public, anon, authenticated;

grant execute on function public.orbit_github_claim_sync_jobs(text, integer, integer) to service_role;
grant execute on function public.orbit_github_complete_sync_job(uuid, text, integer) to service_role;
grant execute on function public.orbit_github_fail_sync_job(uuid, text, integer, text, timestamptz, text) to service_role;
grant execute on function public.orbit_github_heartbeat_worker(text, integer, integer) to service_role;
grant execute on function public.orbit_github_worker_status() to service_role;

commit;
