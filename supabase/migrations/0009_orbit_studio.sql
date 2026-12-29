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
