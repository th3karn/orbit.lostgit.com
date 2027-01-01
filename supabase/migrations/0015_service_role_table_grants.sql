-- Orbit Recovery Fix 04.2 — Migration 0015: Reproducible Least-Privilege service_role Table Grants
--
-- PURPOSE:
--   Codifies the exact least-privilege table grants already applied manually in production
--   so fresh installations, disposable CI databases, and staging environments match production.
--
-- OPERATOR NOTE:
--   DO NOT rerun this migration manually against production if the equivalent grants are already
--   verified present (see docs/recovery/FIX-04-SECURITY-CLOSURE.md).
--   All statements are additive, idempotent, and preserve RLS, ownership, anon, and authenticated.

begin;

-- Append-only server audit log writes (apps/web/src/server/api-context.ts)
grant select, insert on table public.audit_logs to service_role;

-- GitHub App integration server tables (/github/callback, /github/setup, /api/v1/github/disconnect, sync worker)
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

-- Append-only integration events
grant select, insert on table public.github_integration_events to service_role;

commit;
