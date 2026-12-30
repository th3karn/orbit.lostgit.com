# Orbit Database Migration Guide

Applies to `orbit.lostgit.com` (`supabase/migrations/0001` through `0014`).

## 1. Migration Order

| Order  | File                                         | Purpose                                                                                                     | Required                  |
| ------ | -------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | ------------------------- |
| `0001` | `0001_phase1_boundary.sql`                   | Phase 01 boundary marker (comments only)                                                                    | Optional                  |
| `0002` | `0002_core_schemas_and_profiles.sql`         | `orbit_private` schema, enums, profiles, preferences, signup trigger                                        | Yes                       |
| `0003` | `0003_organizations_and_teams.sql`           | Organizations, members, invitations, teams, sole-owner trigger                                              | Yes                       |
| `0004` | `0004_devices_workspaces_and_governance.sql` | Devices, private PATs/device auth, workspaces, projects, audit logs                                         | Yes                       |
| `0005` | `0005_rls_and_grants.sql`                    | Initial RLS policies, org RPCs, explicit grants                                                             | Yes                       |
| `0006` | `0006_storage_buckets_and_policies.sql`      | Private storage buckets (`user-assets`, `organization-assets`, `account-exports`)                           | Yes                       |
| `0007` | `0007_github_integration.sql`                | GitHub connections, installations, repos, imports, webhooks, sync jobs                                      | Yes                       |
| `0008` | `0008_cloud_workspace_infrastructure.sql`    | Runtime specs, volumes, snapshots, usage, private nodes/jobs                                                | Yes                       |
| `0009` | `0009_orbit_studio.sql`                      | Studio prefs, layouts, sessions, trash, private connection grants                                           | Yes                       |
| `0010` | `0010_remote_builds_and_caching.sql`         | Remote build requests, attempts, artifacts, cache entries, leases                                           | Yes                       |
| `0011` | `0011_self_host_and_operations.sql`          | Instance state, operators, enrollment tokens, backups, ops audit                                            | Yes                       |
| `0012` | `0012_monetization_billing_and_metering.sql` | Plans, subscriptions, usage ledger, invoices (kept even while free)                                         | Yes (schema completeness) |
| `0013` | `0013_github_private_rpc.sql`                | `service_role`-only GitHub OAuth state & atomic webhook RPCs                                                | Yes                       |
| `0014` | `0014_security_hardening_and_rls_fixes.sql`  | Additive security hardening: non-recursive RLS, column guards, sole-owner lock, operator/PAT RPCs, backfill | **Yes**                   |

> **Important:** There is no duplicate `0007` inside the repository (`supabase/migrations/` contains exactly one file per prefix `0001`–`0014`). Do **not** run `supabase/seed.sql` or `supabase/verification/*.sql` in production.

## 2. Read-Only Pre-Flight Checks (Supabase SQL Editor)

Run these **read-only** queries before pushing migrations:

```sql
SELECT table_schema, table_name
FROM information_schema.tables
WHERE table_schema IN ('public', 'orbit_private')
  AND table_type = 'BASE TABLE'
ORDER BY table_schema, table_name;

SELECT to_regclass('supabase_migrations.schema_migrations') AS migration_history;

-- Only if the query above returns a non-NULL table name:
SELECT version FROM supabase_migrations.schema_migrations ORDER BY version;

SELECT COUNT(*) AS total_registered_users FROM auth.users;
```

## 3. Disposable Local / Staging Testing

Never test directly on production. On a machine with Docker + Supabase CLI:

```bash
# Fresh install from scratch (LOCAL ONLY — never run on production!)
supabase start
supabase db reset

# Run disposable verification suites (wrapped in BEGIN ... ROLLBACK)
psql "$LOCAL_DB_URL" -v ON_ERROR_STOP=1 -f supabase/verification/0013_github_private_rpc.sql
psql "$LOCAL_DB_URL" -v ON_ERROR_STOP=1 -f supabase/verification/0014_security_hardening.sql

# Regenerate strict TypeScript database types
pnpm db:types
```

### Concurrent Sole-Owner Test (2 Connections)

In a disposable Postgres instance with an org having two active `OWNER`s (`u1`, `u2`), execute simultaneously in two `psql` sessions:

```sql
-- Session 1:
BEGIN;
UPDATE public.organization_members SET role = 'ADMIN' WHERE organization_id = '<org>' AND user_id = '<u1>';
-- Session 2 (blocks on SELECT ... FOR UPDATE on public.organizations until Session 1 commits):
BEGIN;
UPDATE public.organization_members SET role = 'ADMIN' WHERE organization_id = '<org>' AND user_id = '<u2>';
-- Commit Session 1, then Session 2 -> Session 2 MUST fail with sole-owner exception.
```

## 4. Production Deployment via Supabase CLI

Do **not** paste migrations manually into the SQL Editor (that bypasses `supabase_migrations.schema_migrations`).

```powershell
npx supabase --version
npx supabase login
npx supabase link --project-ref YOUR_PROJECT_REF

# Check migration state (read-only)
npx supabase migration list --linked

# Preview pending migrations without modifying production
npx supabase db push --linked --dry-run

# Apply ONLY after disposable testing & explicit approval
npx supabase db push --linked
```

> Note: Newer Supabase CLI versions accept `--remote` instead of `--linked`. If migrations `0001`–`0013` were previously applied, `0014_security_hardening_and_rls_fixes.sql` is additive and idempotent. Never run `supabase db reset` on production.

## 5. Why `0014` Is Additive Instead of Rewriting `0001`–`0013`

Rewriting already-applied migrations breaks history reconciliation across environments. Migration `0014` preserves `0001`–`0013` intact while fixing every discovered RLS recursion, privilege grant, column guard, locking, and backfill gap in one transactional, idempotent step.

## 6. Post-Migration TypeScript Types

`packages/database/src/database.types.ts` has been manually updated to reflect `0013` and `0014` RPC signatures. Once local Supabase is running, regenerate with `pnpm db:types` and verify `pnpm typecheck`.
