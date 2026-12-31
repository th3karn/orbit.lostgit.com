# Orbit Production Recovery — Phase 04 Report

**Repository:** `https://github.com/th3karn/orbit.lostgit.com`  
**Production URL:** `https://orbit.lostgit.com`  
**GitHub App:** `orbit-by-lostgit`  
**Phase:** Production Recovery Phase 04 — GitHub Authorization, Repository Integration & Distributed Synchronization  
**Decision:** **BLOCKED (awaiting Phases 01–03 gates, encrypted user-token vault for `/github/setup` binding, deployed queue worker runtime, live `GITHUB_APP_PRIVATE_KEY`, and dedicated test-repository end-to-end tests)**

All code-side hardening, placeholder removal, worker retry/lease/rate-limit processor, and unit/integration checks completed cleanly. **No** live GitHub App test was executed (no credentials or dedicated test repo available), and `pnpm test:github:integration` (which only prints `BLOCKED`) is **not** counted as passing.

---

## 1. Preconditions

- **Phase 01:** Local repairs PASS; remote CI pending push.
- **Phase 02:** Local Cloudflare/readiness/PEM repairs PASS; remote deploy pending Phase 01 + Dashboard `GITHUB_APP_PRIVATE_KEY` + conflict cleanup.
- **Phase 03:** Read-only audit SQL + real `verify-rls.mjs` created; live production audit & disposable DB execution pending.

---

## 2. GitHub Connection Workflow & Security Audit

1. **Supabase Auth vs Orbit GitHub App:** Kept strictly separated (`@orbit/auth` + Supabase Auth sign in users; Orbit GitHub App accesses authorized repos with read-only `metadata: read` and `contents: read`).
2. **OAuth state protection:**
   - `/api/v1/github/connect` issues cryptographic nonces, persists SHA-256 hash via `service_role`-only RPC `orbit_github_create_state`, sets `HttpOnly; SameSite=Lax; Secure` (on HTTPS) cookie `orbit_gh_oauth_state`, and returns `503` if DB persistence fails.
   - `/github/callback` verifies cookie + DB state (`p_install: false`), consumes atomically once, exchanges code server-side with redacted errors, fetches `/user` profile server-side, upserts `public.github_connections` (`onConflict: "user_id,github_account_id"`), never logs or persists raw tokens in public tables, and preserves query params safely with `sanitizeRedirectPath`.
   - `/github/setup` verifies cookie + DB state (`p_install: true`), validates `installation_id` syntax (`/^\d{1,20}$/`), **never** trusts `?installation_id=` alone, and honestly redirects with `verification_required` (plus `pending_installation_id`) until server-side encrypted user-token vault verification against `GET /user/installations` is wired.
3. **Webhook security & atomic enqueue:**
   - `/api/v1/webhooks/github` enforces `Content-Length <= 2 MiB` before buffering, verifies `X-Hub-Signature-256` against raw unmodified body via `@octokit/webhooks-methods`, and persists delivery + sync job inside one transaction via `orbit_github_enqueue_webhook` (`202` only on commit, `200` on duplicate, `503` when DB unavailable/fails).
4. **Placeholder routes replaced with real DB queries / fail-closed `503`:**
   - [apps/web/src/app/api/v1/github/installations/route.ts](../../apps/web/src/app/api/v1/github/installations/route.ts) — Queries RLS-scoped `public.github_installations` (BIGINT IDs serialized as decimal strings); returns `503` if DB unavailable/fails.
   - [apps/web/src/app/api/v1/github/repositories/route.ts](../../apps/web/src/app/api/v1/github/repositories/route.ts) — Queries RLS-scoped `public.github_repositories` with validated filters, sanitized search term, sorting, and pagination; returns `503` if DB unavailable/fails.
   - [apps/web/src/app/api/v1/github/disconnect/route.ts](../../apps/web/src/app/api/v1/github/disconnect/route.ts) — Updates `github_connections` to `DISCONNECTED`, revokes active `github_installation_bindings`, invalidates scoped token cache prefix, records audit event, and returns `503` if DB fails.
5. **Sync worker (`services/github-sync`):**
   - Added `isLeaseExpired()`, rate-limit-aware `planRetryDecision()` (respects `retryAfterSeconds` / `resetAt` and transitions to `DEAD_LETTER` at `maxAttempts`), and `processClaimedSyncJob()` (redacts errors, never fakes `COMPLETED` for unregistered handlers).
   - **Honest gap:** No live deployed background consumer currently polls `orbit_private.claim_github_sync_jobs()`. Enqueued webhook jobs will remain `QUEUED` until a worker host is deployed with least-privileged credentials and concrete GitHub API handlers.

---

## 3. Files Modified / Created in Phase 04

- **Modified:**
  - [apps/web/src/app/api/v1/github/installations/route.ts](../../apps/web/src/app/api/v1/github/installations/route.ts)
  - [apps/web/src/app/api/v1/github/repositories/route.ts](../../apps/web/src/app/api/v1/github/repositories/route.ts)
  - [apps/web/src/app/api/v1/github/disconnect/route.ts](../../apps/web/src/app/api/v1/github/disconnect/route.ts)
  - [apps/web/src/app/github/setup/route.ts](../../apps/web/src/app/github/setup/route.ts)
  - [services/github-sync/src/worker.ts](../../services/github-sync/src/worker.ts)
- **Created:**
  - [services/github-sync/tests/worker.test.ts](../../services/github-sync/tests/worker.test.ts)
  - [docs/recovery/PHASE-04-REPORT.md](PHASE-04-REPORT.md) (this report)

---

## 4. Validation Results (Exact Exit Codes)

| Command                                          | Exit Code | Outcome               | Details                                                                                                   |
| ------------------------------------------------ | --------- | --------------------- | --------------------------------------------------------------------------------------------------------- |
| `pnpm check:github`                              | `0`       | **PASS**              | Builds + typechecks `@orbit/github`, `@orbit/repository-analysis`, `@orbit/github-sync`; `14/14` tests    |
| `vitest run services/github-sync/tests`          | `0`       | **PASS**              | `3/3` tests (lease expiry, rate-limit backoff/dead-letter, handler dispatch & secret redaction)           |
| `pnpm test:github`                               | `0`       | **PASS**              | `2/2` files, `14/14` tests                                                                                |
| `pnpm test:github:auth`                          | `0`       | **PASS**              | `12/12` tests                                                                                             |
| `pnpm test:github:installations`                 | `0`       | **PASS**              | `12/12` tests                                                                                             |
| `pnpm test:github:repositories`                  | `0`       | **PASS**              | `12/12` tests                                                                                             |
| `pnpm test:github:analysis`                      | `0`       | **PASS**              | `2/2` tests                                                                                               |
| `pnpm test:github:webhooks`                      | `0`       | **PASS**              | `12/12` tests                                                                                             |
| `pnpm test:github:sync`                          | `0`       | **PASS**              | `12/12` tests                                                                                             |
| `pnpm test:github:permissions`                   | `0`       | **PASS**              | `12/12` tests                                                                                             |
| `pnpm test:integration`                          | `0`       | **PASS**              | `7/7` files, `16/16` tests                                                                                |
| `pnpm lint:web` & `pnpm typecheck:web`           | `0`       | **PASS**              | `0` errors                                                                                                |
| `pnpm format:check`                              | `0`       | **PASS**              | All matched files formatted                                                                               |
| `pnpm test:github:integration` (live GitHub App) | N/A       | **NOT RUN (BLOCKED)** | Requires live `GITHUB_APP_*` credentials (incl. `GITHUB_APP_PRIVATE_KEY`) and a dedicated test repository |

---

## 5. Test Matrix (Unit vs Live End-to-End)

| Scenario                                                  | Unit / Contract Test                                                                  | Live End-to-End Test                                      |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| Successful GitHub account authorization                   | **PASS** (`github-integration.test.ts`)                                               | **BLOCKED**                                               |
| Invalid / expired / wrong-user / replayed OAuth state     | **PASS**                                                                              | **BLOCKED**                                               |
| Unauthorized `installation_id` & cross-tenant access      | **PASS** (`verifyUserOwnsInstallation`, `evaluatePrivateRepositoryAccess`)            | **BLOCKED**                                               |
| Repository installation, selection & binding              | Route wired to RLS DB (`installations`, `repositories`); `/github/setup` fails closed | **BLOCKED** (needs encrypted user-token vault + live API) |
| Private repo access & revoked repo access                 | **PASS** (`evaluatePrivateRepositoryAccess`)                                          | **BLOCKED**                                               |
| Framework & package manager detection                     | **PASS** (`repository-analysis` `2/2`)                                                | **BLOCKED**                                               |
| Duplicate webhook, invalid signature, persistence failure | **PASS** (`12/12`)                                                                    | **BLOCKED**                                               |
| Actual sync worker polling & execution                    | **PASS** (`worker.test.ts` `3/3` processor logic)                                     | **BLOCKED** (no deployed worker runtime)                  |
| Rate-limit recovery & dead-letter                         | **PASS** (`worker.test.ts` `3/3`)                                                     | **BLOCKED**                                               |

---

## 6. Remaining Blockers Before Phase 04 Exit Gate Passes

1. Complete Phases 01, 02, and 03 exit gates (green CI, Cloudflare deploy with `GITHUB_APP_PRIVATE_KEY` Runtime Secret, verified Supabase schema).
2. Implement server-side encrypted user-token vault storage (referencing `orbit_private.github_credential_references`) so `/github/setup` can call `verifyUserOwnsInstallation()` authoritatively and persist `github_installations` / `github_installation_bindings`.
3. Deploy a dedicated background consumer for `orbit_private.claim_github_sync_jobs()` wiring concrete Octokit handlers into `processClaimedSyncJob()`.
4. Run live end-to-end tests against a dedicated GitHub test repository with explicit owner authorization.
5. Keep public GitHub App installations restricted until all live security tests pass.

**Phase 04 Final Decision:** **BLOCKED** (code-side repairs & unit tests pass; live end-to-end verification, encrypted credential vault, and deployed sync consumer remain pending).
