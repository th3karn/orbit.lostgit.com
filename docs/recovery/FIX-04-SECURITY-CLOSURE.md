# Fix 04 — Database Security Closure & Migration Reconciliation

**Initial Commit SHA:** `809d49f9d2f033a82676f668dd96d428d3e525f8`  
**Branch:** `main`  
**Supabase Project:** `https://hswgyiyeewjcedmzxxei.supabase.co`  
**Production:** `https://orbit.lostgit.com`

---

## 1. Root Cause & Closure Summary

Live read-only production probes revealed that `service_role` held only `REFERENCES, TRIGGER, TRUNCATE` on `public.*` tables (`403 42501 permission denied` for `SELECT`/`INSERT`/`UPDATE`). The least-privilege grants for `public.audit_logs` and `public.github_*` were applied in production and verified live (`200 OK`, plus live `profile.updated` audit log row persisted).

To keep fresh installations, staging, and disposable CI databases reproducible without modifying production history:

- Added **`supabase/migrations/0015_service_role_table_grants.sql`** (exact least-privilege table grants only — zero `GRANT ALL`, zero `DELETE`, zero changes to `anon` or `authenticated`).
- Added **`.github/workflows/supabase-security.yml`** (Ubuntu runner with pinned Supabase CLI `2.20.5` to spin up a disposable local database and run all 6 SQL security verification suites — zero production credentials).
- Added SQL verification suites:
  - `supabase/verification/0015_service_role_permissions.sql`
  - `supabase/verification/rls-tenant-isolation.sql`
  - `supabase/verification/storage-tenant-isolation.sql`
  - `supabase/verification/github-tenant-isolation.sql`

---

## 2. Migration Reconciliation Matrix

| Migration                                  | Category                                                 | Production Status                                                     | Operator Action                                              |
| ------------------------------------------ | -------------------------------------------------------- | --------------------------------------------------------------------- | ------------------------------------------------------------ |
| `0001`–`0014`                              | **A. Already satisfied**                                 | Applied manually via SQL Editor (schema `0014` verified live)         | **DO NOT rerun**                                             |
| `0015_service_role_table_grants.sql`       | **A. Already satisfied**                                 | Equivalent grants already applied manually and verified `200 OK` live | **DO NOT rerun manually** unless discrepancy found           |
| `0016_github_encrypted_credentials.sql`    | **B. New DB capability** / **C. Manual review required** | Not yet applied in production                                         | Review & apply before live GitHub App account connection     |
| `0017_github_repository_authorization.sql` | **B. New DB capability** / **C. Manual review required** | Not yet applied in production                                         | Review & apply before live repo discovery, webhooks & worker |

_(Do NOT blindly run `supabase db push` or `supabase db reset` against production because `0001`–`0014` were applied via SQL Editor and migration history may not reflect physical state.)_

---

## 3. Existing `service_role` Privileges Note

Production `service_role` currently carries Supabase default `REFERENCES, TRIGGER, TRUNCATE` privileges on `public.*` tables. These were documented without automatically revoking them so existing database tooling is not disrupted. User/org/billing tables remain ungranted for `SELECT`/`INSERT`/`UPDATE` to `service_role` (`403 42501`), keeping least privilege intact via `authenticated` + RLS.

---

## 4. Verification Status

| Check                                                                                                                              | Verdict        | Evidence                                                                                                                  |
| ---------------------------------------------------------------------------------------------------------------------------------- | -------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Migration ordering & static security audit (`0001`–`0017`)                                                                         | **PASS**       | `tests/integration/migrations-static-audit.test.ts` (9/9) + `packages/auth/tests/auth-rbac-and-sql.test.ts` (11/11)       |
| Production `anon` isolation (33 `public` tables, 8 `orbit_private`, 9 RPCs, 3 buckets)                                             | **PASS**       | Zero leaks verified live via read-only probe                                                                              |
| Production `service_role` grants (`audit_logs` + `github_*`)                                                                       | **PASS**       | Verified `200 OK` live; `profile.updated` row recorded                                                                    |
| Production SQL summary (`tables_missing_rls`, `secdef_missing_search_path`, `orbit_private_client_grants`, `auth_users_missing_*`) | **PASS**       | All returned `0` in Supabase SQL Editor                                                                                   |
| Disposable local Supabase CI execution (`0013`–`0017` + RLS/storage/GitHub SQL suites)                                             | **UNVERIFIED** | Local Windows host lacks `docker`/`supabase`/`psql`; runnable workflow added in `.github/workflows/supabase-security.yml` |
| Live 2-account RBAC & storage isolation test                                                                                       | **UNVERIFIED** | Requires disposable staging project or CI run of `supabase-security.yml`                                                  |
| Google OAuth & email/password manual login tests                                                                                   | **UNVERIFIED** | Manual browser verification pending                                                                                       |
| Rotation of exposed `GITHUB_APP_WEBHOOK_SECRET` & OAuth Client Secret                                                              | **UNVERIFIED** | Manual owner action pending confirmation                                                                                  |
