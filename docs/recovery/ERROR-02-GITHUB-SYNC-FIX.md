# Orbit Recovery — Error 02: GitHub Repository Synchronization & Testing Report

## 1. Starting Commit

- **Local HEAD before Error 02:** `5cf6a63` (`fix(db): remove unintended anonymous GitHub table privileges and enforce least-privilege regression checks` — Error 01 preserved intact on `main`, not pushed)
- **Last remotely reviewed commit:** `eb90399eee5f5586b954a796aff3b0df984da0ba`
- **Branch:** `main`
- **Remote push / production deployment:** Not executed (local commit only)

## 2. Confirmed Root Causes

| Defect                                                                            | Location                                                                        | Impact                                                                                                                                |
| --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Silent `.catch(() => undefined)` on initial repository discovery                  | `apps/web/src/app/github/setup/route.ts`                                        | Thrown exceptions and failed sync results disappeared silently while redirecting with `?status=verified`                              |
| Silent `if (repoErr \|\| !upserted) continue;` on repository upsert               | `apps/web/src/server/github/sync-service.ts`                                    | Failed repository writes were skipped with no failure counter or status change                                                        |
| Unchecked `github_installation_repositories` upsert                               | `apps/web/src/server/github/sync-service.ts`                                    | Mapping errors were ignored and execution proceeded to user visibility grants                                                         |
| Unchecked `github_user_repository_access` upsert                                  | `apps/web/src/server/github/sync-service.ts`                                    | Permission write failures were ignored while still counting the repository as synchronized                                            |
| False `SYNC_COMPLETED` / `ok: true` after partial failure                         | `apps/web/src/server/github/sync-service.ts`                                    | Returned `{ ok: true, discoveredCount: activeRepoIds.length, error: null }` even when rows failed or threw                            |
| 5-page cap without explicit incomplete/continuation tracking                      | `apps/web/src/server/github/sync-service.ts`                                    | Installations with >500 repositories truncated silently with no `hasMore`, `nextPage`, or continuation job                            |
| No HTTP request timeouts or provider error classification                         | `apps/web/src/server/github/sync-service.ts`                                    | Missing classification for `401`, `403`, `404`, `409`, `422`, `429`, `500–504`, `AbortError`, and malformed payloads                  |
| Unconditional `DEAD_LETTER`/completion semantics for partial sync worker outcomes | `services/github-sync/src/worker.ts`                                            | Worker needed a shared discovery adapter preventing partial or unhandled continuation batches from falsely reporting `COMPLETED`      |
| Static GitHub Installations & Repositories dashboard pages                        | `apps/web/src/app/(dashboard)/app/github/{installations,repositories}/page.tsx` | Did not load real verified installations, latest sync statuses, retry buttons, or distinguish DB failures from genuine 0 repositories |

## 3. Modified & Added Files

- **Modified:**
  - `apps/web/src/server/github/sync-service.ts`
  - `apps/web/src/app/github/setup/route.ts`
  - `apps/web/src/app/api/v1/github/installations/route.ts`
  - `services/github-sync/src/worker.ts`
  - `services/github-sync/tests/worker.test.ts`
  - `apps/web/src/app/(dashboard)/app/github/installations/page.tsx`
  - `apps/web/src/app/(dashboard)/app/github/repositories/page.tsx`
  - `vitest.config.mts` (added `"@": path.resolve(__dirname, "apps/web/src")` alias so Next.js route handlers are directly unit-testable)
- **Added:**
  - `apps/web/src/app/api/v1/github/installations/[id]/sync/route.ts`
  - `apps/web/src/components/github-installations-client.tsx`
  - `apps/web/tests/github-sync-service.test.ts`
  - `apps/web/tests/github-setup-route.test.ts`
  - `tests/e2e/github-sync-ui.spec.ts`
  - `docs/recovery/ERROR-02-GITHUB-SYNC-FIX.md`

## 4. Previous Behavior

- `/github/setup` discarded exceptions and unsuccessful return values from `syncInstallationRepositoriesForUser` via `.catch(() => undefined)` and always redirected to `/app/github/installations?status=verified`.
- `syncInstallationRepositoriesForUser` silently dropped failed repository upserts, ignored installation mapping and user access upsert errors, had no timeout or `Link` header handling, silently stopped at 5 pages (500 repos), did not reconcile removed access, and returned `{ ok: true }` on partial/total persistence failure.
- No authorized manual installation retry endpoint existed (`POST /api/v1/github/installations/[id]/sync`).
- `/app/github/installations` and `/app/github/repositories` rendered static placeholder cards regardless of database state or sync status.

## 5. Corrected Behavior

- **Typed synchronization result (`GitHubSyncResult`):** reports `ok` (`true` only for `SYNC_COMPLETED`), `status` (`SYNC_COMPLETED`, `SYNC_PARTIAL`, `SYNC_FAILED`, `SYNC_QUEUED`, `REAUTHORIZATION_REQUIRED`, `RATE_LIMITED`, `ACCESS_REVOKED`), `discoveredCount`, `persistedCount`, `authorizedCount`, `skippedCount`, `failedCount`, `revokedCount`, `incomplete`, `hasMore`, `nextPage`, `retryable`, `syncRunId`, `failureCategories`, sanitized `error`, `retryAfterSeconds`, and `rateLimitResetAt`.
- **Prerequisite-ordered persistence:** `github_repositories` must return a valid row ID before `github_installation_repositories` is written; `github_installation_repositories` must succeed before `github_user_repository_access` is written. Zero silent drops and zero orphaned mappings.
- **Bounded pagination & continuation:** defaults to 5 pages (max 10) per Worker invocation, deduplicates by `repo.id`, honors GitHub `Link: rel="next"` and `total_count`, guards against infinite duplicate-page loops, marks `hasMore: true`, `incomplete: true`, `nextPage: endPage + 1`, and `PAGINATION_TRUNCATED`, and never returns `SYNC_COMPLETED` when pages remain.
- **Safe access revocation:** previously active `github_user_repository_access` rows are marked `REVOKED` only after a clean, complete, page-1 discovery with zero failures, zero skips, and zero remaining pages.
- **Provider resilience:** `fetchWithTimeout` (`AbortController`, default 10s), `parseRateLimitHeaders`, classification for `401`, `403` (rate limit vs revoked), `404`, `409`, `422`, `429`, `500–504`, `AbortError`, network errors, and malformed JSON/items.
- **Durable tracking & sanitized logs:** records `github_sync_runs` (`RUNNING` → `COMPLETED` | `COMPLETED_WITH_WARNINGS` | `FAILED` with sanitized `warnings[]`) and `github_integration_events`. Operational logs omit tokens, SQL errors, connection strings, and private repository names.
- **`GET /github/setup`:** wraps sync in `try/catch`, preserves verified installation bindings even when sync fails, queues durable retry/continuation jobs via `orbit_github_enqueue_webhook` (`enqueueInstallationSyncJob`), records sanitized audit metadata, and redirects with explicit `sync_status`, counts, `incomplete`, `retry_queued`, and `request_id`.
- **Authorized retry endpoint:** `POST /api/v1/github/installations/[id]/sync` uses the exact same `syncInstallationRepositoriesForUser` and `enqueueInstallationSyncJob` logic as `/github/setup`.
- **Shared worker adapter:** `createInstallationDiscoveryHandler` in `services/github-sync/src/worker.ts` prevents partially failed or unqueued continuation batches from being marked `COMPLETED`, routes retryable auth/rate-limit errors through `planRetryDecision`, and sends non-retryable auth failures straight to `DEAD_LETTER`.
- **Dashboard UX:** `/app/github/installations` displays setup/sync status banners, DB load errors with Retry, real installation cards, last sync status/warnings, duplicate-click-guarded **Retry Sync** button, and **Reconnect GitHub** CTA when reauthorization is required. `/app/github/repositories` distinguishes DB errors, reauthorization required, incomplete sync warnings, genuine `0 repositories available`, and live authorized repository rows.

## 6. Database Changes

- **Status:** `NOT APPLICABLE` (no new migration required).
- Existing tables and RPCs from migrations `0007`, `0015`, `0017`, and `0018` (`github_sync_runs`, `github_integration_events`, `github_repositories`, `github_installation_repositories`, `github_user_repository_access`, `orbit_github_enqueue_webhook`) already support all required persistence, active deduplication, and fenced worker transitions.
- Error 01 migration `0018_github_anonymous_privilege_hardening.sql` was preserved completely untouched.

## 7. Automated Tests Added

- **`apps/web/tests/github-sync-service.test.ts` (17 tests):** covers TEST 01, 04, 05, 06, 07, 08, 09, 10, 11, 12 (parameterized for `0, 1, 99, 100, 101, 499, 500, 501, 1000` repositories), 13, 14 (real AES-256-GCM vault refresh), 15, 16, 17, 18, 19, 20, 21, 23, and 25.
- **`apps/web/tests/github-setup-route.test.ts` (4 tests):** covers TEST 01, 02, 03, 12, and 22 directly against `GET /github/setup` (including thrown exceptions, returned failures, `hasMore: true` continuation enqueue, and zero secret exposure in redirect URLs/logs).
- **`services/github-sync/tests/worker.test.ts` (+1 test block covering `createInstallationDiscoveryHandler`):** covers Test 24 stale lease rejection (existing test), continuation enqueue, failed continuation enqueue → `RETRY_SCHEDULED`, non-retryable auth failure → `DEAD_LETTER`, and partial row failure → `RETRY_SCHEDULED`.
- **`tests/e2e/github-sync-ui.spec.ts` (8 tests):** verifies `/app/github/installations` callback status banners (`SYNC_COMPLETED`, `SYNC_PARTIAL`, `SYNC_FAILED`, `RATE_LIMITED`, `REAUTHORIZATION_REQUIRED`, `approval_pending`, `invalid_state`), mobile overflow (`390x844`), desktop `/app/github/repositories` & `/app/github/connect`, zero console errors, and no leaked secrets/SQL text.

## 8. Test Execution Results

| Command / Suite                                                                                               | Status       | Evidence                                                                                                                                                          |
| ------------------------------------------------------------------------------------------------------------- | ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `vitest run apps/web/tests services/github-sync/tests packages/github/tests`                                  | `PASS`       | 8/8 files, 49/49 tests passed                                                                                                                                     |
| `pnpm check:github` (`@orbit/github`, `@orbit/repository-analysis`, `@orbit/github-sync` build + tests + tsc) | `PASS`       | 4/4 files, 19/19 tests passed, exit `0`                                                                                                                           |
| `pnpm --filter @orbit/github-sync build` & `typecheck`                                                        | `PASS`       | exit `0`                                                                                                                                                          |
| `pnpm build:web`                                                                                              | `PASS`       | Compiled & generated 147 routes including `/api/v1/github/installations/[id]/sync`                                                                                |
| `pnpm typecheck:web`                                                                                          | `PASS`       | exit `0`                                                                                                                                                          |
| `pnpm lint:web`                                                                                               | `PASS`       | `eslint src`, exit `0`                                                                                                                                            |
| `pnpm test:web:e2e` (initial parallel run, 2 workers)                                                         | `FAIL`       | 36/37 passed (all 8/8 `github-sync-ui.spec.ts` passed; 1 pre-existing multi-route `web.spec.ts:234` test hit 30s timeout under CPU contention)                    |
| `playwright test tests/e2e/web.spec.ts --grep "marketing, product, auth, and dashboard" --workers=1`          | `PASS`       | 1/1 passed in `29.3s` (exit `0`)                                                                                                                                  |
| `pnpm run cf:build`                                                                                           | `PASS`       | Cloudflare Workers `vinext` bundle built cleanly (exit `0`)                                                                                                       |
| `pnpm format:check`                                                                                           | `PASS`       | Prettier check exit `0`                                                                                                                                           |
| `git diff --check`                                                                                            | `PASS`       | exit `0`                                                                                                                                                          |
| Disposable Supabase SQL suites (`0013`–`0015`, `rls`, `storage`, `github-tenant-isolation`)                   | `UNVERIFIED` | `psql`, `supabase`, and `docker` are not installed on this Windows host; executes on Ubuntu GitHub Actions (`.github/workflows/supabase-security.yml`) after push |
| Live GitHub App end-to-end sync against real installation                                                     | `UNVERIFIED` | Requires operator pushing changes, configuring `ORBIT_TOKEN_ENCRYPTION_KEY`, and running a real installation flow                                                 |

## 9. Browser Verification Results

- **Status:** `PASS` (unauthenticated/banner & responsive UI verification)
- All 8/8 tests in `tests/e2e/github-sync-ui.spec.ts` passed with zero console errors, zero horizontal overflow on mobile (`390x844`), and zero secret/SQL exposure.
- **Note:** Authenticated browser testing against a live Supabase + GitHub App installation remains `UNVERIFIED` and separate from mocked/banner verification.

## 10. Pagination Verification Results

- **Status:** `PASS` (deterministic unit tests)
- Verified counts: `0`, `1`, `99`, `100`, `101`, `499`, `500`, `501`, and `1000`.
- Counts `0`–`500` complete in 1 batch (`SYNC_COMPLETED`, `hasMore: false`, `incomplete: false`).
- Counts `501` and `1000` stop cleanly at 500 with `SYNC_PARTIAL`, `hasMore: true`, `incomplete: true`, `nextPage: 6`, `PAGINATION_TRUNCATED`, and finish cleanly with zero duplicates on continuation batch `startPage: 6`.

## 11. Authorization Verification Results

- **Status:** `PASS` (unit/static verification); live DB RLS verification `UNVERIFIED` locally
- Verified unit invariants:
  - Failed `github_repositories` upsert or missing row creates neither `github_installation_repositories` nor `github_user_repository_access`.
  - Failed `github_installation_repositories` upsert never creates `github_user_repository_access`.
  - Incomplete, rate-limited, failed, or paginated discovery never revokes existing active `github_user_repository_access` grants.
  - Clean complete page-1 discovery accurately revokes access for removed repositories.
  - `POST /api/v1/github/installations/[id]/sync` enforces authentication, installation UUID validation, RLS visibility, and active/non-suspended installation status.

## 12. Cloudflare Build Result

- **Status:** `PASS` (`pnpm run cf:build` exit `0`)

## 13. Remaining External Dependencies

- Ubuntu GitHub Actions runner to execute `.github/workflows/supabase-security.yml` against disposable Postgres for Error 01 (`0018`) and existing suites (`0013`–`0015`, `rls`, `storage`, `github-tenant-isolation`).
- Live GitHub App + Supabase environment for authenticated real-world sync verification.
- Background cron trigger wiring (Cloudflare scheduled handler or external runner) invoking `services/github-sync` worker batches against production RPCs.

## 14. Manual Configuration Requirements

- Rotate previously exposed `GITHUB_APP_WEBHOOK_SECRET` and `Orbit Login` OAuth Client Secret if not already rotated.
- Set server-only `ORBIT_TOKEN_ENCRYPTION_KEY` in Cloudflare Runtime Secrets and local `.env.local` for encrypted token vault operation.
- Review and apply migrations `0016`, `0017`, and `0018` in production when ready (**never rerun `0001`–`0014`**).
- When ready to run CI against both Error 01 (`5cf6a63`) and Error 02 commits, run `git push origin main`.

## 15. Remaining Known Errors

- **Error 01 (local commit `5cf6a63`, awaiting push & Ubuntu CI run):** disposable Supabase security suite has not yet been re-executed remotely since `eb90399`.
- **Follow-up outside Error 01/02 scope:** 44 `public.*` tables created in migrations `0008`–`0012` do not have explicit `revoke all ... from public, anon` statements on `public` (only `orbit_private` was revoked). Audit in a dedicated follow-up task.
- **Pre-existing Playwright test pacing:** `tests/e2e/web.spec.ts:234` navigates ~25 routes in one 30s test and passed solo in `29.3s`, leaving minimal headroom under parallel CPU load.
- **Errors 03–10 on roadmap:** remain pending per project schedule.
