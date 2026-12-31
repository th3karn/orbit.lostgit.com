# Recovery Phase 07 — RLS & Multi-Tenant Security Verification

**Date:** 2026-12-31  
**Status:** `BLOCKED` (static audit passes; live disposable PostgreSQL RLS tests could not run because `psql` / `docker` / `supabase` are absent on this host)

## 1. Static Security Verification (Completed)

- **Zero `.schema("orbit_private")` calls** exist in `apps/web/src/`.
- **Migration `0013_github_private_rpc.sql`**: All 4 RPCs (`orbit_github_create_state`, `orbit_github_find_state`, `orbit_github_consume_state`, `orbit_github_enqueue_webhook`) use `SECURITY DEFINER`, `set search_path = ''`, revoke `EXECUTE` from `public, anon, authenticated`, and grant `EXECUTE` only to `service_role`.
- **Migration `0014_security_hardening_and_rls_fixes.sql`**: Addresses circular `workspaces`/`workspace_members` RLS (`42P17`), protected column guards, `claim_initial_operator` privilege revocation, `ADMIN`-vs-`OWNER` escalation blocking, `FOR UPDATE` sole-owner lock, cross-org guards, RLS on private `0011`/`0012` tables, PAT RPCs, and strict UUID checks in `org_assets_*`.
- **Migration `0007_github_integration.sql`**: Enables RLS on all 15 Phase 09 tables (`11` `public` + `4` `orbit_private`), revokes all grants on `orbit_private` tables from `public, anon, authenticated`, locks `SECURITY DEFINER` `search_path = ''`.
- **New hardened API routes**: `activity`, `imports`, `installations/[id]`, `repositories/[id]`, `repositories/[id]/branches`, `repositories/[id]/analysis` now query exclusively through the caller's RLS-scoped `createOrbitServerClient()`, validate UUIDs, and return `503 SERVICE_UNAVAILABLE` on DB error instead of fake empty `200 OK` responses.

## 2. Live Disposable DB Test Matrix (`pnpm test:rls`)

| Script                                              | Purpose                                                                                                             | Local Result                                                                         |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `scripts/db/verify-rls.mjs`                         | Runs `0013` and `0014` verification SQL against disposable Postgres                                                 | Exit `2` (honest prerequisite block: `psql` / `ORBIT_DISPOSABLE_DB_URL` unavailable) |
| `supabase/verification/0013_github_private_rpc.sql` | RPC privileges, org check, OAuth expiry/replay/cross-op/cross-tenant, webhook dedup                                 | **Pending disposable DB**                                                            |
| `supabase/verification/0014_security_hardening.sql` | Cross-tenant isolation, `OWNER`/`ADMIN`/`MEMBER`/`VIEWER` RBAC, sole-owner race, protected columns, storage buckets | **Pending disposable DB**                                                            |

## 3. Known Security Follow-Ups

1. Confirm in production that `orbit_private` is **not** listed in PostgREST exposed schemas (run audit query #12).
2. Add global HTTP security headers (`Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `X-Frame-Options` / `frame-ancestors`, CSP) in `apps/web` before public launch.
3. Resolve `pnpm audit --prod` moderate advisory (`fflate <0.7.5`, `GHSA-px8p-9vwx-vf98`, transitive via `vinext -> @vercel/og -> satori`).
4. Verify `SUPABASE_SECRET_KEY` and `ORBIT_TOKEN_ENCRYPTION_KEY` never appear in `NEXT_PUBLIC_*` variables or client bundles.
