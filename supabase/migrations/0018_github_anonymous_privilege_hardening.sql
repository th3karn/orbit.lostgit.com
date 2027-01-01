-- Orbit Recovery Error 01 — Migration 0018: Remove Unintended Anonymous & PUBLIC Privileges on GitHub Tables
--
-- ROOT CAUSE:
--   Migration 0005 revoked table privileges from `anon` on tables created in 0002..0004 only.
--   Migration 0007 created 11 `public.github_*` tables afterwards and only ran REVOKE on `orbit_private`.
--   On a fresh Supabase database initialization (e.g., disposable CI `supabase db reset`),
--   default privileges leave `anon` with unexpected privileges on `public.github_*` tables.
--
-- SCOPE:
--   - Forward-only, additive, idempotent revocation strictly for `public` and `anon`.
--   - Preserves all existing `authenticated` RLS-scoped SELECT grants and `service_role` grants.
--   - Preserves all RLS policies, ownership, and data.
--   - Adjusts default privileges for future `public` tables created by the migration owner so `anon`
--     does not inherit table privileges automatically going forward.

begin;

-- Explicitly revoke all table privileges from PUBLIC and anon on audit_logs and all 12 GitHub tables.
revoke all on table public.audit_logs from public, anon;
revoke all on table public.github_connections from public, anon;
revoke all on table public.github_installations from public, anon;
revoke all on table public.github_installation_bindings from public, anon;
revoke all on table public.github_repositories from public, anon;
revoke all on table public.github_installation_repositories from public, anon;
revoke all on table public.github_repository_branches from public, anon;
revoke all on table public.github_repository_imports from public, anon;
revoke all on table public.github_repository_analysis from public, anon;
revoke all on table public.github_repository_dependencies from public, anon;
revoke all on table public.github_integration_events from public, anon;
revoke all on table public.github_sync_runs from public, anon;
revoke all on table public.github_user_repository_access from public, anon;

-- Re-assert intended least-privilege client read grants (RLS remains enforced on every table).
grant select on table public.github_connections to authenticated;
grant select on table public.github_installations to authenticated;
grant select on table public.github_installation_bindings to authenticated;
grant select on table public.github_repositories to authenticated;
grant select on table public.github_installation_repositories to authenticated;
grant select on table public.github_repository_branches to authenticated;
grant select on table public.github_repository_imports to authenticated;
grant select on table public.github_repository_analysis to authenticated;
grant select on table public.github_repository_dependencies to authenticated;
grant select on table public.github_integration_events to authenticated;
grant select on table public.github_sync_runs to authenticated;
grant select on table public.github_user_repository_access to authenticated;

-- Re-assert intended least-privilege server grants for service_role (zero DELETE, zero GRANT ALL).
grant select, insert on table public.audit_logs to service_role;
grant select, insert on table public.github_integration_events to service_role;
grant select, insert, update on table public.github_connections to service_role;
grant select, insert, update on table public.github_installations to service_role;
grant select, insert, update on table public.github_installation_bindings to service_role;
grant select, insert, update on table public.github_repositories to service_role;
grant select, insert, update on table public.github_installation_repositories to service_role;
grant select, insert, update on table public.github_repository_branches to service_role;
grant select, insert, update on table public.github_repository_imports to service_role;
grant select, insert, update on table public.github_repository_analysis to service_role;
grant select, insert, update on table public.github_repository_dependencies to service_role;
grant select, insert, update on table public.github_sync_runs to service_role;
grant select, insert, update on table public.github_user_repository_access to service_role;

-- Prevent future tables created in schema public by this role from granting privileges to anon automatically.
alter default privileges in schema public revoke all on tables from public, anon;

commit;
