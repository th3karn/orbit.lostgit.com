# Recovery Phase 07 — Database Audit

**Date:** 2026-12-31  
**Target Schema Version:** `0014_security_hardening_and_rls_fixes`  
**Status:** `BLOCKED` (live read-only SQL audit pending owner execution; no direct `psql` / `DATABASE_URL` access from this environment)

## 1. Existing Read-Only Audit Script

Extended [`supabase/verification/production-readonly-audit.sql`](file:///c:/Users/HP%20OC/Desktop/orbit.lostgit.com/supabase/verification/production-readonly-audit.sql) with queries **11–15** (100% read-only `SELECT`, zero DDL, zero writes, zero PII):

| Query        | Purpose                                                                                                    | Status                                         |
| ------------ | ---------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| 1            | All tables in `public` & `orbit_private` + `relrowsecurity` / `relforcerowsecurity`                        | Ready for owner execution                      |
| 2            | Views (`personal_access_tokens_public` with `security_invoker=true`)                                       | Ready                                          |
| 3            | Enums (`orbit_role`, `membership_status`)                                                                  | Ready                                          |
| 4            | Key unique/dedup indexes (`idx_gh_bindings_personal_unique`, `idx_gh_jobs_active_dedup`, etc.)             | Ready                                          |
| 5            | Security & lifecycle triggers (`on_auth_user_created`, `trg_prevent_sole_owner_removal`, etc.)             | Ready                                          |
| 6            | Storage buckets (expect all private: `public = false`)                                                     | Ready                                          |
| 7            | Key RLS policies on `profiles`, `workspaces`, `organization_members`, `storage.objects`, etc.              | Ready                                          |
| 8            | All `SECURITY DEFINER` functions (`search_path=""` + `anon`/`authenticated`/`service_role` execute matrix) | Ready                                          |
| 9            | `supabase_migrations.schema_migrations` existence check                                                    | Ready                                          |
| 10           | Aggregate table counts (`auth.users`, `profiles`, preference tables)                                       | Verified from owner screenshot (`0` rows each) |
| **11 (new)** | **Per-user missing-record consistency** (`left join` counts without PII/emails)                            | Ready                                          |
| **12 (new)** | **`orbit_private` privilege leak check** (returns rows only if `anon`/`authenticated` hold grants)         | Ready                                          |
| **13 (new)** | **`orbit_private.github_sync_jobs` backlog & expired-lease summary**                                       | Ready                                          |
| **14 (new)** | **GitHub table existence, RLS state, and column count summary**                                            | Ready                                          |
| **15 (new)** | **`orbit_private.claim_github_sync_jobs` execute privilege check**                                         | Ready (documents known PostgREST gap)          |

## 2. Live Production Evidence Observed (Owner Screenshot, 2026-12-31)

| Table                             | Observed Row Count | Notes                                                |
| --------------------------------- | ------------------ | ---------------------------------------------------- |
| `auth.users`                      | `0`                | Schema exists; zero registered users at capture time |
| `public.profiles`                 | `0`                | Table exists                                         |
| `public.user_preferences`         | `0`                | Table exists                                         |
| `public.notification_preferences` | `0`                | Table exists                                         |
| `public.sync_preferences`         | `0`                | Table exists                                         |

## 3. Unverified Items Blocking Database Sign-Off

1. `supabase_migrations.schema_migrations` contents have not been queried yet.
2. Migrations `0013_github_private_rpc.sql` and `0014_security_hardening_and_rls_fixes.sql` have **not** been confirmed present in production (the deployed Worker still reports `schemaTarget: "0011_self_host_and_operations"`).
3. Queries 1–8 and 11–15 have not yet been executed against production.
4. `public.orbit_revoke_personal_access_token` is currently invoked with a nil UUID by `apps/web/src/app/api/v1/health/ready/route.ts` to probe `0014` existence; while a nil UUID updates `0` rows, replacing it with a purely read-only schema probe RPC is recommended in a future additive migration.
5. `orbit_private.claim_github_sync_jobs` (defined in `0007_github_integration.sql`) revokes `EXECUTE` from `public, anon, authenticated` without granting `service_role` or exposing a `service_role`-only wrapper in `public`.

## 4. Environment Limitations (Honest)

This host lacks `psql`, `supabase`, `docker`, `podman`, `pg_dump`, and `ORBIT_DISPOSABLE_DB_URL`. No production database mutations were attempted.
