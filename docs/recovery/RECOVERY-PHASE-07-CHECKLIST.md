# Recovery Phase 07 — Verification Checklist

**Date:** 2026-12-31  
**Phase 07 Verdict:** `BLOCKED`

## Entry Gate

- [ ] Recovery Phase 06 committed, pushed, and `ci-gate` green on GitHub (`main` still at `51e3374`, `8/9` passed, macOS integration failed remotely)
- [x] Uncommitted Phase 06 work preserved cleanly on `fix/recovery-phase-06-ci-deployment`
- [x] Production deployments and DB mutations kept blocked

## Local Audit, Hardening & Code Quality

- [x] Complete route-by-route audit of Supabase Auth, DB, and GitHub App endpoints
- [x] Extended `supabase/verification/production-readonly-audit.sql` (queries 11–15: per-user consistency, `orbit_private` privilege leak check, sync queue summary, GitHub table inventory, `claim_github_sync_jobs` grant check)
- [x] Implemented AES-256-GCM AAD-bound credential vault helper (`packages/github/src/token-vault.ts`, exported from `@orbit/github/server`)
- [x] Unit tests for token vault (`packages/github/tests/token-vault.test.ts`)
- [x] Replaced fake `200 OK` empty stubs (`activity`, `imports`) and static error stubs (`installations/[id]`, `repositories/[id]`, `repositories/[id]/branches`, `repositories/[id]/analysis`) with UUID-validated RLS queries failing closed with `503`
- [x] Removed unnecessary `as never` RPC casts in `connect`, `callback`, `setup`, and `webhooks/github` routes
- [x] Tightened `Number.isSafeInteger` positive ID check in `webhooks/github/route.ts`
- [x] `pnpm check:github` exited `0` (`3/3` test files, `16/16` tests)
- [x] `pnpm check:backend` exited `0` (after clearing stale `.next/types` left by `vinext`)
- [x] `pnpm --filter @orbit/github-sync test` exited `0`
- [x] `pnpm test:integration` exited `0` (`7/7` test files, `16/16` tests)
- [x] `pnpm build:web` exited `0` (`176/176` static pages)
- [x] `pnpm run cf:build` exited `0`
- [ ] `pnpm test:rls` live execution (exited `2` honestly — `psql` / Docker / `ORBIT_DISPOSABLE_DB_URL` unavailable)

## Live Production / External Prerequisites (Pending Owner)

- [ ] Run `supabase/verification/production-readonly-audit.sql` in production Supabase SQL Editor and archive output
- [ ] Verify `supabase_migrations.schema_migrations` mismatch & reconcile only proven-equivalent versions with owner approval
- [ ] Run `0013` and `0014` verification scripts on a disposable Supabase database
- [ ] Fix missing `GITHUB_APP_PRIVATE_KEY` secret in Cloudflare Dashboard for Worker `orbit-lostgit-com`
- [ ] Deploy updated Worker after Phase 06 passes CI and owner approves
- [ ] Run live Supabase Auth flows (signup, confirm, login, refresh, logout, reset, GitHub OAuth)
- [ ] Run live multi-tenant RBAC/RLS tests (`OWNER`, `ADMIN`, `MEMBER`, `VIEWER`, sole-owner race, storage buckets)
- [ ] Provision `ORBIT_TOKEN_ENCRYPTION_KEY` + credential envelope RPC to complete `/github/setup` ownership binding
- [ ] Add `service_role`-only `public.orbit_github_claim_sync_jobs` wrapper RPC + deploy live sync consumer
- [ ] Verify live signed GitHub webhook delivery, replay deduplication, and background processing
- [ ] Add global HTTP security headers and resolve `fflate <0.7.5` (`GHSA-px8p-9vwx-vf98`) advisory
