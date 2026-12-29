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
