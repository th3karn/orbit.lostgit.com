# Recovery Phase 07 — Migration Reconciliation Strategy

**Date:** 2026-12-31  
**Status:** `BLOCKED` (pending read-only production audit output + owner approval)

## 1. Current Migration Inventory

- `supabase/migrations/` contains exactly **14** numbered migrations (`0001_phase1_boundary.sql` through `0014_security_hardening_and_rls_fixes.sql`).
- Combined SQL setup file was moved out of `supabase/migrations/` to [`supabase/setup/Orbit-Complete-Database-0001-0014.sql`](file:///c:/Users/HP%20OC/Desktop/orbit.lostgit.com/supabase/setup/Orbit-Complete-Database-0001-0014.sql) in Recovery Phase 01 (uncommitted on `fix/recovery-phase-06-ci-deployment`? Note: already moved in commit `51e3374` on `main`).
- **WARNING:** `supabase/setup/Orbit-Complete-Database-0001-0014.sql` lines `3253–3362` contain an uncommented `begin; do $$ ... $$; rollback;` verification appendix. **Do NOT re-run this file against production.**

## 2. Why Migration History Mismatch Exists

The project owner executed the combined SQL file manually in the Supabase SQL Editor rather than via `supabase db push`. Manual SQL execution creates schema objects **without** recording versions in `supabase_migrations.schema_migrations`.

## 3. Safe Reconciliation Procedure (Owner-Gated)

Do **not** run `supabase db push`, `supabase db reset`, or `supabase migration repair` blindly.

1. **Snapshot first**: Take a verified Supabase backup/point-in-time snapshot before any future schema or migration-history repair.
2. **Execute read-only audit**: Run [`supabase/verification/production-readonly-audit.sql`](file:///c:/Users/HP%20OC/Desktop/orbit.lostgit.com/supabase/verification/production-readonly-audit.sql) in the Supabase SQL Editor and archive the JSON/CSV result.
3. **Compare object-by-object** against migrations `0001`–`0014` (tables, views, enums, indexes, triggers, storage buckets, RLS policies, `SECURITY DEFINER` `proconfig` + execute privileges).
4. **Only for migrations proven 100% equivalent** in production, request explicit owner sign-off to mark each version applied individually:
   ```text
   supabase migration repair --status applied <version>
   ```
5. **For any missing migration (e.g., `0013` or `0014`)**: Test first on a disposable Supabase project, execute both verification scripts (`supabase/verification/0013_github_private_rpc.sql`, `supabase/verification/0014_security_hardening.sql`), and only then apply the single missing additive migration with owner approval.

## 4. Future Additive Migration Needed (Do Not Number Until Approved)

- `public.orbit_github_claim_sync_jobs(...)` (`service_role`-only `SECURITY DEFINER` wrapper with `set search_path = ''`) to enable PostgREST-based workers to claim queued jobs from `orbit_private.github_sync_jobs`.
- Optional `public.orbit_schema_capabilities()` (`service_role`-only read-only function) so `/api/v1/health/ready` never invokes `orbit_revoke_personal_access_token` during readiness checks.
- Optional `public.orbit_github_store_credential_envelope(...)` / `orbit_github_read_credential_envelope(...)` (`service_role`-only) to store AES-256-GCM envelopes produced by `@orbit/github/server`'s `encryptVaultCredential`.
