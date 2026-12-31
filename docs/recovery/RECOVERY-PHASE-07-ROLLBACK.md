# Recovery Phase 07 — Rollback & Recovery Procedures

**Date:** 2026-12-31

## 1. Local Code Changes (Zero Production Impact)

All Recovery Phase 07 changes are local working-tree edits and new files. No production database, Cloudflare Worker, or GitHub App configuration was modified during this phase.

To revert only Phase 07 edits (while preserving uncommitted Phase 06 edits):

- Remove new files:
  - `packages/github/src/token-vault.ts`
  - `packages/github/tests/token-vault.test.ts`
  - `docs/recovery/RECOVERY-PHASE-07-*.md`
- Restore modified Phase 07 files via `git checkout -- <path>`:
  - `packages/github/src/server.ts`
  - `supabase/verification/production-readonly-audit.sql`
  - `apps/web/src/app/api/v1/github/activity/route.ts`
  - `apps/web/src/app/api/v1/github/imports/route.ts`
  - `apps/web/src/app/api/v1/github/installations/[id]/route.ts`
  - `apps/web/src/app/api/v1/github/repositories/[id]/route.ts`
  - `apps/web/src/app/api/v1/github/repositories/[id]/branches/route.ts`
  - `apps/web/src/app/api/v1/github/repositories/[id]/analysis/route.ts`
  - `apps/web/src/app/api/v1/github/connect/route.ts`
  - `apps/web/src/app/api/v1/webhooks/github/route.ts`
  - `apps/web/src/app/github/callback/route.ts`
  - `apps/web/src/app/github/setup/route.ts`

## 2. Database Rollback Guardrails

- Never run `supabase db reset` or drop production schemas.
- If a future additive migration (`0015+`) fails on staging, revert on staging first; in production, restore from the pre-migration snapshot/PITR.
- Never run `supabase/setup/Orbit-Complete-Database-0001-0014.sql` on an existing database.

## 3. Cloudflare Worker Rollback

- Before any approved Phase 06/07 Worker deployment, record the active Cloudflare Worker version ID.
- If smoke checks fail after deployment, roll back immediately in Cloudflare Dashboard (`Workers & Pages -> orbit-lostgit-com -> Deployments -> Rollback`) or via `cf` version rollback without deleting Dashboard secrets.
- Always keep `ORBIT_PUBLIC_REGISTRATION_ENABLED=false` and `ORBIT_UNTRUSTED_EXECUTION_ENABLED=false` during rollback.
