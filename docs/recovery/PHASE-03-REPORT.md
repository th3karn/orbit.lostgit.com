# Orbit Production Recovery — Phase 03 Report

**Repository:** `https://github.com/th3karn/orbit.lostgit.com`  
**Production URL:** `https://orbit.lostgit.com`  
**Phase:** Production Recovery Phase 03 — Database Integrity, Authentication & Tenant Security  
**Decision:** **BLOCKED (awaiting read-only production audit output, disposable PostgreSQL RLS execution, Phase 01/02 gates, and explicit migration-history reconciliation approval)**

No production database command, migration repair, reset, data mutation, or Phase 04 work was executed. No unrestricted production credentials were requested or used.

---

## 1. Preconditions

- **Phase 01:** Local repairs PASS; remote GitHub Actions CI pending push.
- **Phase 02:** Local Cloudflare/readiness/PEM repairs PASS; remote deploy pending Phase 01 CI + Dashboard `GITHUB_APP_PRIVATE_KEY` + conflict reconciliation.

---

## 2. Combined SQL vs Numbered Migrations (`0001`–`0014`)

Compared [supabase/setup/Orbit-Complete-Database-0001-0014.sql](../../supabase/setup/Orbit-Complete-Database-0001-0014.sql) against every numbered file in `supabase/migrations/`:

| Migration(s)                                | Exact Match?            | Notes                                                                                                                                                                                                                         |
| ------------------------------------------- | ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `0001` through `0012`                       | **YES (verbatim)**      | Full file contents match `Orbit-Complete-Database-0001-0014.sql` exactly.                                                                                                                                                     |
| `0013_github_private_rpc.sql`               | Structurally equivalent | Outer `begin;`/`commit;` stripped inside the single outer transaction.                                                                                                                                                        |
| `0014_security_hardening_and_rls_fixes.sql` | Structurally equivalent | Outer `begin;`/`commit;` stripped and custom section header comment used (`-- MIGRATION 0014 \| security_hardening`).                                                                                                         |
| Appendix (lines 3253–3362)                  | **WARNING**             | Comment header says `-- LOCAL-ONLY APPENDIX (disabled...)`, **but** the `begin; do $$ ... $$; rollback;` verification block is **not commented out**. Never re-execute `Orbit-Complete-Database-0001-0014.sql` in production. |

---

## 3. Expected vs Actual Production Schema

Because this host has **no** authorized connection to production Supabase (and `psql`/`docker`/`supabase` CLI are not installed locally), live production schema inspection is **NOT YET VERIFIED**.

Run [supabase/verification/production-readonly-audit.sql](../../supabase/verification/production-readonly-audit.sql) in the **Supabase SQL Editor** (100% read-only `SELECT` statements; zero writes, zero DDL, zero locks) and compare its output against:

- **Tables:** All `public` and `orbit_private` tables from `0002`–`0012` must exist with `rls_enabled = true`.
- **Views:** `public.personal_access_tokens_public` with `security_invoker=true` in `reloptions`.
- **Enums:** `public.orbit_role` (`OWNER`, `ADMIN`, `MEMBER`, `VIEWER`) and `public.membership_status` (`ACTIVE`, `SUSPENDED`).
- **Key indexes:** `idx_gh_bindings_personal_unique`, `idx_gh_jobs_active_dedup`, `idx_workspaces_owner_slug`, `idx_workspaces_org_slug`, `idx_billing_customer_unique`.
- **Key triggers:** `on_auth_user_created` (`auth.users`), `trg_prevent_sole_owner_removal`, `trg_guard_profile_protected_columns`, `trg_guard_notification_update`, `trg_guard_org_invitation_update`, `trg_guard_workspace_ownership`, `trg_guard_cloud_project_ownership`.
- **Storage buckets:** `user-assets`, `organization-assets`, `account-exports` — all `public = false`.
- **Policies:** Non-recursive `workspaces_select` (`orbit_private.is_workspace_member`), `org_members_update_admin` / `org_members_delete_admin_or_self` blocking `ADMIN`-on-`OWNER`, strict UUID regex in `org_assets_*`.
- **`SECURITY DEFINER` functions:** Every function has `search_path=""` in `proconfig`; `claim_initial_operator`, `claim_*_jobs`, `claim_build_requests`, `orbit_github_*`, and `orbit_*_personal_access_token` show `anon_exec = false`, `auth_exec = false`, `service_exec = true`.
- **Backfill counts:** `auth_users === profiles === user_preferences === notification_preferences === sync_preferences`.
- **PostgREST schema exposure:** Confirm in Supabase Dashboard → **API Settings → Exposed schemas** that `orbit_private` is **NOT** listed.

---

## 4. Safe Migration-History Reconciliation Plan

Running `Orbit-Complete-Database-0001-0014.sql` manually in the SQL Editor does **not** populate `supabase_migrations.schema_migrations`. Before resuming `supabase db push`:

1. Execute [supabase/verification/production-readonly-audit.sql](../../supabase/verification/production-readonly-audit.sql) read-only and save the output.
2. Confirm query #9 (`supabase_migrations.schema_migrations`) to see which versions (if any) are currently recorded.
3. Verify **every** table, view, enum, index, trigger, bucket, policy, `SECURITY DEFINER` `proconfig`, and privilege check matches `0001`–`0014`.
4. **Only after** equivalence is proven **and** you explicitly approve:
   ```powershell
   npx supabase link --project-ref YOUR_PROJECT_REF
   npx supabase migration list --linked
   # Mark ONLY proven-equivalent versions as applied (do NOT run blindly):
   # npx supabase migration repair --status applied 0001 0002 0003 0004 0005 0006 0007 0008 0009 0010 0011 0012 0013 0014
   npx supabase db push --linked --dry-run
   ```
5. Confirm `--dry-run` reports zero pending destructive changes. Future schema changes must use **new additive migrations** (`0015_*.sql`).

---

## 5. Disposable RLS Verification Runner (No Fake `PASS`)

Replaced the old `test:rls` placeholder (which printed `BLOCKED` and exited `0`) with [scripts/db/verify-rls.mjs](../../scripts/db/verify-rls.mjs):

- Refuses non-loopback URLs unless `--allow-staging-disposable` is explicitly passed.
- Runs `supabase/verification/0013_github_private_rpc.sql` and `supabase/verification/0014_security_hardening.sql` with `psql -v ON_ERROR_STOP=1`.
- Exits **`2`** honestly when `psql` or `ORBIT_DISPOSABLE_DB_URL` is missing (never reports false success).

Usage on a machine with Docker + Supabase CLI + `psql`:

```bash
supabase start
supabase db reset   # LOCAL DISPOSABLE ONLY — NEVER PRODUCTION
ORBIT_DISPOSABLE_DB_URL="postgresql://postgres:postgres@127.0.0.1:54322/postgres" pnpm test:rls
pnpm db:types
```

---

## 6. Local Validation Results (Exact Exit Codes)

| Command                   | Exit Code | Outcome     | Details                                                                                           |
| ------------------------- | --------- | ----------- | ------------------------------------------------------------------------------------------------- |
| `pnpm check:backend`      | `0`       | **PASS**    | `@orbit/auth` (`11/11`) + typecheck (`@orbit/auth`, `@orbit/database`, `@orbit/web`) + `lint:web` |
| `pnpm test:auth`          | `0`       | **PASS**    | `11/11` passed                                                                                    |
| `pnpm test:authorization` | `0`       | **PASS**    | `11/11` passed                                                                                    |
| `pnpm test:api`           | `0`       | **PASS**    | `11/11` passed                                                                                    |
| `pnpm typecheck`          | `0`       | **PASS**    | `74/74` Turborepo tasks (clean `.next/types`)                                                     |
| `pnpm test:integration`   | `0`       | **PASS**    | `7/7` files, `16/16` tests (incl. `migrations-static-audit.test.ts` `8/8`)                        |
| `pnpm test:rls`           | **`2`**   | **BLOCKED** | Honest exit `2`: `psql` not installed on this host                                                |
| `pnpm test:web:e2e`       | `0`       | **PASS**    | `12/12` Playwright tests passed                                                                   |

---

## 7. Test Coverage Matrix (Verified vs Pending Live DB)

| Security / Auth Requirement                                                | Unit / Static Test                    | Live Disposable DB / Browser Test                   |
| -------------------------------------------------------------------------- | ------------------------------------- | --------------------------------------------------- |
| `OWNER` / `ADMIN` / `MEMBER` / `VIEWER` RBAC & `AAL2` MFA                  | **PASS** (`@orbit/auth`)              | **BLOCKED** (needs live Supabase)                   |
| Protected `account_status`, notification fields, export status             | **PASS** (`0014` static audit)        | **BLOCKED** (`0014_security_hardening.sql`)         |
| Cross-org access denial & non-recursive `workspaces` RLS                   | **PASS** (`0014` static audit)        | **BLOCKED** (`0014_security_hardening.sql`)         |
| Sole-owner race-condition lock (`FOR UPDATE`)                              | **PASS** (`0014` static audit)        | **BLOCKED** (2-connection `psql` test)              |
| Operator enrollment RPC (`claim_initial_operator`) lockdown                | **PASS** (`0014` static audit)        | **BLOCKED** (`0014_security_hardening.sql`)         |
| GitHub OAuth state expiry, replay, cross-op, webhook rollback              | **PASS** (`@orbit/github` `12/12`)    | **BLOCKED** (`0013_github_private_rpc.sql`)         |
| PAT creation, expiry, revocation & `token_hash` hiding                     | **PASS** (`@orbit/auth` + typed RPCs) | **BLOCKED** (`0014_security_hardening.sql`)         |
| Private Storage buckets & strict UUID regex                                | **PASS** (`0014` static audit)        | **BLOCKED** (needs live Storage API)                |
| Signup, confirmation, login, logout, password reset, refresh, GitHub OAuth | **NOT RUN**                           | **BLOCKED** (needs live Supabase Auth + GitHub App) |
| `orbit_private` unexposed in PostgREST (`config.toml` + `apps/web/src`)    | **PASS** (`migrations-static-audit`)  | **PENDING** (verify live API Settings)              |
| `pnpm db:types` regeneration from validated schema                         | Manual types updated (`0002`–`0014`)  | **BLOCKED** (needs local Supabase CLI)              |

---

## 8. Remaining Blockers

1. Run [production-readonly-audit.sql](../../supabase/verification/production-readonly-audit.sql) in Supabase SQL Editor and verify every object exists (especially `0013`/`0014` RPCs, triggers, RLS, and `auth.users` backfill counts).
2. Run `pnpm test:rls` + the 2-connection sole-owner race test + `pnpm db:types` against a disposable Postgres/Supabase instance with Docker + `psql`.
3. Reconcile `supabase_migrations.schema_migrations` **only after** equivalence is confirmed and owner explicitly approves.
4. Execute live Auth / OAuth / org / workspace / storage smoke tests with test accounts.
5. Keep billing, unrestricted public registration (`ORBIT_PUBLIC_REGISTRATION_ENABLED=false`), and managed code execution (`ORBIT_UNTRUSTED_EXECUTION_ENABLED=false`) disabled.

**Phase 03 Final Decision:** **BLOCKED** — do **not** proceed to Phase 04 until the live audit, disposable DB verification, controlled auth tests, and migration history reconciliation pass.
