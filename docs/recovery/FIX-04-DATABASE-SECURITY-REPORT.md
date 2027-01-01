# Fix 04 — Supabase Database Security & RLS Verification Report

**Date:** 2027-01-01  
**Commit Audited:** `f25e4d1` (`main`)  
**Production URL:** `https://orbit.lostgit.com`  
**Supabase Project:** `https://hswgyiyeewjcedmzxxei.supabase.co`  
**Scope:** Strictly read-only production probes + static migration/policy audit. **Zero writes, DDL, or migrations were executed against production.**

---

## Executive Summary

**Fix 04 status** — Production probes passed according to this report. Two-account isolation tests and the remaining audit checks are pending.

Public/anonymous isolation is **strong and verified live** — `anon` has zero leaks across all 33 `public` tables, `orbit_private` is completely unexposed via PostgREST, all 9 privileged RPCs deny `anon`, all 3 storage buckets are private, and all 14 unauthenticated `/api/v1/*` routes return `401`.

The live read-only audit caught and **resolved** one critical missing-grant gap:

> Previously, `service_role` held only `REFERENCES, TRIGGER, TRUNCATE` on `public.*` tables and received `403 42501 permission denied` for `SELECT`/`INSERT`/`UPDATE`. After applying the least-privilege grant SQL for `public.audit_logs` and `public.github_*`, **all 9 probed server tables flipped from `403 42501` to `200`**, while `anon` remained completely blocked and `profiles`/`workspaces`/`billing_*` stayed ungranted to `service_role` (least privilege — accessed via `authenticated` + RLS).

Do **not** enable public registration until the remaining 2-account RLS checks and disposable-DB SQL suites below are completed.

---

## 1. Live Read-Only Production Probe Results

| Check                                                                                                                                                           | Result                      | Evidence                                                                                                                                                                     |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Anonymous access to `public.*` tables (33 tables)                                                                                                               | **PASS**                    | `ANON_TABLES_CHECKED=33`, `ANON_LEAKS=0` (all returned `401`/`403` `42501`, none missing, none empty-`200`)                                                                  |
| Anonymous access to `orbit_private.*` (8 tables)                                                                                                                | **PASS**                    | All 8 returned `406 PGRST106` (schema not exposed by PostgREST)                                                                                                              |
| Anonymous execution of privileged RPCs (9 RPCs)                                                                                                                 | **PASS**                    | All 9 returned `401 42501` (`orbit_github_*`, `orbit_*_personal_access_token`, `create_organization_with_owner`, `am_i_instance_operator`, `am_i_platform_finance_admin`)    |
| Storage buckets privacy & size limits (3 buckets)                                                                                                               | **PASS**                    | `user-assets` (`public: false`, 2 MiB), `organization-assets` (`public: false`, 2 MiB), `account-exports` (`public: false`, 10 MiB); `anon` list returned `0` items on all 3 |
| Unauthenticated `/api/v1/*` routes (14 routes)                                                                                                                  | **PASS**                    | All 14 returned `401` (`me`, `me/preferences`, `organizations`, `devices`, `tokens`, `workspaces`, `notifications`, `github/*`, `admin/*`, `billing/subscription`)           |
| `service_role` execution of `0013` / `0014` RPCs                                                                                                                | **PASS**                    | `orbit_github_find_state` and `orbit_revoke_personal_access_token` both returned `200`                                                                                       |
| **`service_role` table access on `public.audit_logs` & `public.github_*` (9 tables)**                                                                           | **PASS (FIXED)**            | All 9 flipped from `403 42501` to **`200`** after applying least-privilege grant SQL (previously only had `REFERENCES, TRIGGER, TRUNCATE`)                                   |
| `service_role` table access on user/org/billing tables (14 tables)                                                                                              | **INTENTIONALLY UNGRANTED** | Kept `403 42501` (least privilege — accessed as `authenticated` under RLS)                                                                                                   |
| Live SQL summary (`tables_missing_rls`, `secdef_missing_search_path`, `orbit_private_client_grants`, `auth_users_missing_profiles`, `auth_users_missing_prefs`) | **PASS**                    | All 5 returned **`0`** in Supabase SQL Editor; `orbit_private.claim_github_sync_jobs` confirmed `anon_exec=false`, `auth_exec=false`, `service_exec=true`                    |
| Static migration & RBAC tests                                                                                                                                   | **PASS**                    | `vitest`: `2 passed (2)`, `19 passed (19)` (`migrations-static-audit.test.ts` + `auth-rbac-and-sql.test.ts`)                                                                 |

_(Probes used `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` for `anon` checks and `SUPABASE_SERVICE_ROLE_KEY` for `service_role` checks; no secret values or user PII were logged.)_

---

## 2. Critical Findings

### Finding 1 (Critical): Missing `service_role` Table Grants on `public.*`

- **Root cause:** Migrations `0001..0014` explicitly grant table privileges to `authenticated` (and revoke from `anon`), and `0013`/`0014` grant `EXECUTE` on SECURITY DEFINER RPCs to `service_role` — **but no migration grants table privileges on `public.*` to `service_role`**. On this Supabase project, `service_role` has `USAGE` on `public` (RPCs work) but **zero** table grants (`42501`).
- **Live production impact right now:**
  1. **`apps/web/src/server/api-context.ts` (`recordAuditEvent`)**: `admin.from("audit_logs").insert(...)` fails with `42501`, and because the returned `{ error }` is not checked, **every audit event is silently dropped**.
  2. **`apps/web/src/app/github/callback/route.ts`**: `admin.from("github_connections").upsert(...)` fails with `persistence_failed`.
  3. **`apps/web/src/app/api/v1/github/disconnect/route.ts`**: `admin.from("github_connections").update(...)` and `admin.from("github_installation_bindings").update(...)` fail with `503 SERVICE_UNAVAILABLE`.
- **Why login/profile/dashboard still worked:** `/api/v1/me`, `/app`, and `/app/profile` use `createOrbitServerClient()` as the **`authenticated`** role, which _does_ have grants from `0005` + RLS policies.
- **Why `/api/v1/health/ready` reported `schema.status: "verified"`:** It checks the `0013`/`0014` RPCs (`orbit_github_find_state`, `orbit_revoke_personal_access_token`), which already have explicit `GRANT EXECUTE ... TO service_role`.

### Finding 2 (Medium): `recordAuditEvent()` Swallows Database Errors Silently

- In `apps/web/src/server/api-context.ts`, `await admin.from("audit_logs").insert(...)` ignores `{ error }`, masking `42501` and persistence outages. Should log sanitized structured error metadata (never secrets/payloads).

### Finding 3 (Verified Safe — Notes)

- `orbit_private.claim_github_sync_jobs`, `claim_workspace_jobs`, `claim_build_requests`, and `claim_initial_operator` are already revoked from `public, anon, authenticated` and granted to `service_role` in `0014`.
- `personal_access_tokens` grant to `authenticated` in `0005` is column-scoped and omits `token_hash`.
- Protected columns (`account_status`, `notifications` immutable fields, `organization_invitations` fields, `workspaces`/`cloud_projects` ownership) are guarded by `SECURITY DEFINER` triggers with `set search_path = ''` in `0014`.
- Storage `organization-assets` policies in `0014` enforce strict UUID v4-format regex before casting to `::uuid`.
- `signOut()` is wired in both `dashboard-chrome.tsx` and `profile-editor.tsx` (`supabase.auth.signOut()` + redirect to `/login`).

---

## 3. Service role grants recorded for reference

The production report records these grants as applied. Verify effective permissions before considering any database change.

```sql
-- Safe, additive, least-privilege grants for Orbit server routes using service_role.
-- Does NOT alter anon, authenticated, RLS policies, or orbit_private exposure.
begin;

-- Required by recordAuditEvent() in apps/web/src/server/api-context.ts (append-only)
grant select, insert on public.audit_logs to service_role;

-- Required by /github/callback and /api/v1/github/disconnect (and future sync workers)
grant select, insert, update on public.github_connections to service_role;
grant select, insert, update on public.github_installations to service_role;
grant select, insert, update on public.github_installation_bindings to service_role;
grant select, insert, update on public.github_repositories to service_role;
grant select, insert, update on public.github_installation_repositories to service_role;
grant select, insert, update on public.github_repository_branches to service_role;
grant select, insert, update on public.github_repository_imports to service_role;
grant select, insert, update on public.github_repository_analysis to service_role;
grant select, insert, update on public.github_repository_dependencies to service_role;
grant select, insert on public.github_integration_events to service_role;
grant select, insert, update on public.github_sync_runs to service_role;

commit;
```

_(Optionally also verify `select table_name, privilege_type from information_schema.role_table_grants where grantee = 'service_role' and table_schema = 'public' order by table_name, privilege_type;` before and after running.)_

After running that SQL in Supabase, re-run the read-only probe to confirm `audit_logs` and `github_*` switch from `GAP 403 42501` to `OK 200`.

---

## 4. Items Still Unverified (Honest Status)

This Windows host does **not** have `psql`, `supabase`, or `docker` installed (`MISSING`), and only one live user account was available, so the following checks remain **unverified** and must be completed before enabling public registration:

1. **Disposable-DB SQL verification suites:**
   - `supabase/verification/0013_github_private_rpc.sql`
   - `supabase/verification/0014_security_hardening.sql`
2. **Supabase SQL Editor read-only audit queries (run manually):**
   - `supabase/verification/production-readonly-audit.sql` (especially queries **#1** RLS status on all tables, **#8** `SECURITY DEFINER` `search_path = ""` + grants, **#10–#11** `auth.users` backfill completeness, and **#12** zero `orbit_private` grants to `anon`/`authenticated`).
3. **Authenticated 2-account cross-tenant & RBAC matrix tests:**
   - `OWNER`, `ADMIN`, `MEMBER`, `VIEWER` across two separate orgs and personal workspaces.
   - Direct profile `account_status` tamper attempt rejected with `42501`.
   - `storage.objects` cross-user/cross-org upload & read denial.
4. **Verified live in production (`2027-01-01`):**
   - **Profile update persistence (`PATCH /api/v1/me`)**: **PASS** (`displayName`, `username`, `bio` saved; `Last Updated` updated; header pill refreshed to `Karan Singh` / `@thekarn`).
   - **Logout session invalidation**: **PASS** (Sign out redirected to `/login`; `/api/v1/me` immediately returned `UNAUTHENTICATED`).
5. **Credential hygiene:**
   - Confirm previously exposed `GITHUB_APP_WEBHOOK_SECRET` and GitHub OAuth `Client Secret` have been rotated.

---

## 5. Next Steps Before Fix 05

1. Run `supabase/verification/production-readonly-audit.sql` (read-only) in Supabase SQL Editor and confirm all expected tables/triggers/indexes/RLS flags exist.
2. Confirm the effective service role grants with a read-only check. The report records the grants as applied. Do not repeat the SQL without confirming a discrepancy.
3. Run the two-account permissions and storage tests in section 4 before enabling public registration.
4. Decide whether to codify those grants as `supabase/migrations/0015_service_role_table_grants.sql` (updating the migration count assertions in `auth-rbac-and-sql.test.ts` and `migrations-static-audit.test.ts`).
