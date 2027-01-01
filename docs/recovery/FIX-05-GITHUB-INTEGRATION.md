# Fix 05 — GitHub App Production Integration Report

**Initial Commit SHA:** `809d49f9d2f033a82676f668dd96d428d3e525f8`  
**Branch:** `main`  
**GitHub App:** `orbit-by-lostgit` (App ID `6453905`)  
**Separate Supabase Login OAuth App:** `Orbit Login`

---

## 1. Architecture Decisions

1. **Encrypted Credential Vault (`0016_github_encrypted_credentials.sql`)**
   - Reuses `packages/github/src/token-vault.ts` (AES-256-GCM with AAD bound to `userId|connectionId|credentialKind`).
   - Requires dedicated server-only `ORBIT_TOKEN_ENCRYPTION_KEY` (zero fallback keys).
   - Stores ciphertext envelopes strictly inside `orbit_private.github_encrypted_credentials` accessed via `service_role`-only RPCs (`orbit_github_upsert_credential`, `orbit_github_get_active_credential`, `orbit_github_acquire_refresh_lock`, `orbit_github_release_refresh_lock`, `orbit_github_revoke_user_credentials`).
   - Missing encryption configuration fails closed for GitHub App connection without affecting Supabase GitHub login.
2. **Session-Bound OAuth State (`_v2` RPCs)**
   - Preserves `0013` RPC signatures intact while adding `orbit_github_find_state_v2` / `orbit_github_consume_state_v2` enforcing `p_session_id` bound via HttpOnly `orbit_gh_oauth_session` cookie.
   - `github_connections` is upserted as `PENDING` and only promoted to `CONNECTED` after encrypted credentials persist durably.
3. **Installation Verification (`/github/setup`)**
   - Replaces the unconditional `verification_required` stub with paginated `GET /user/installations` verification (`expectedAppId` checked), Orbit org `OWNER`/`ADMIN` enforcement, partial-index-safe personal binding persistence, and bounded initial repository discovery.
4. **Repository-Level Authorization (`0017_github_repository_authorization.sql`)**
   - Introduces `public.github_user_repository_access` (24h expiry TTL) and `orbit_private.user_can_read_gh_repository()`.
   - Private repository reads require intersection of: active installation, `SELECTED` repo, active binding, AND non-expired `ACTIVE` user access grant.
5. **Active-Only Webhook Deduplication & Fenced Worker**
   - Fixes `public.orbit_github_enqueue_webhook()` to coalesce only against active states (`QUEUED`, `CLAIMED`, `RUNNING`, `RETRY_SCHEDULED`), preventing historical `COMPLETED`/`FAILED`/`DEAD_LETTER` rows from blocking legitimate future syncs.
   - Upgrades `services/github-sync/src/worker.ts` with `runWorkerBatch()` and `createPostgrestSyncQueueStore()` backed by fenced `0017` RPCs (`orbit_github_claim_sync_jobs`, `orbit_github_complete_sync_job`, `orbit_github_fail_sync_job`, `orbit_github_heartbeat_worker`).
6. **OAuth Error Handling & Sign-Out Cleanups**
   - Added `apps/web/src/lib/auth/oauth-errors.ts` and `apps/web/src/components/auth-error-banner.tsx` (`useSyncExternalStore`) to classify query and `#hash` OAuth errors into safe static messages and strip sensitive callback parameters.
   - Eliminated both `@next/next/no-location-assign-relative-destination` lint warnings in `dashboard-chrome.tsx` and `profile-editor.tsx`.

---

## 2. Final Verdicts

| Gate                               | Verdict        | Notes                                                                                                                                                                                             |
| ---------------------------------- | -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **FIX 04 IMPLEMENTATION**          | **PASS**       | `0015`, CI workflow, and SQL verification suites added                                                                                                                                            |
| **FIX 04 SECURITY VERIFICATION**   | **UNVERIFIED** | Prod anon/`service_role`/SQL summary passed; disposable CI multi-account RLS/storage suite pending execution on GitHub Actions                                                                    |
| **FIX 05 IMPLEMENTATION**          | **PASS**       | Migrations `0016`/`0017`, vault persistence/refresh, session-bound OAuth, setup verification, repo auth, import/sync/analyze routes, fenced worker, dashboard counts, and diagnostics implemented |
| **FIX 05 AUTOMATED VERIFICATION**  | **PASS**       | Unit, static migration, RBAC, auth error, GitHub vault/pagination, and fenced worker tests passing (see exact test output in final report)                                                        |
| **FIX 05 PRODUCTION VERIFICATION** | **UNVERIFIED** | Requires operator to apply `0016` & `0017`, set `ORBIT_TOKEN_ENCRYPTION_KEY`, schedule worker cron, and run `FIX-05-PRODUCTION-VERIFICATION.md` against `orbit-test-project`                      |
| **PUBLIC RELEASE READINESS**       | **BLOCKED**    | Keep `ORBIT_PUBLIC_REGISTRATION_ENABLED=false` and `ORBIT_UNTRUSTED_EXECUTION_ENABLED=false` until Fix 04 CI + Fix 05 live verification + Fix 08 checks pass                                      |
