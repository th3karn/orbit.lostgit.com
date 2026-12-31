# Recovery Phase 07 — GitHub Sync Worker Architecture & Status

**Date:** 2026-12-31  
**Status:** `BLOCKED` (worker logic unit-tested; **no background consumer is deployed** and PostgREST claim RPC wrapper is missing)

## 1. Current Implementation (`services/github-sync/src/worker.ts`)

| Capability                                                 | Status                    | Evidence                                                                                                                                                                                           |
| ---------------------------------------------------------- | ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Lease expiry detection (`isLeaseExpired`)                  | Implemented & unit-tested | `services/github-sync/tests/worker.test.ts`                                                                                                                                                        |
| Rate-limit aware exponential backoff (`planRetryDecision`) | Implemented & unit-tested | Honors `retry-after` and `x-ratelimit-reset`, caps at `900_000ms`, transitions to `DEAD_LETTER` at `maxAttempts`                                                                                   |
| Deterministic job runner (`processClaimedSyncJob`)         | Implemented & unit-tested | Fails honestly (`RETRY_SCHEDULED`/`DEAD_LETTER`) when no handler registered — never returns fake `COMPLETED`                                                                                       |
| Error sanitization                                         | Implemented               | Calls `sanitizeGitHubErrorText` (redacts `ghp_*`, `github_pat_*`, `Bearer *`)                                                                                                                      |
| `runWorkerPreflight()`                                     | Implemented               | Exits cleanly when credentials are missing                                                                                                                                                         |
| **Live DB job polling loop**                               | **NOT implemented**       | Only preflight exits cleanly; no continuous consumer deployed                                                                                                                                      |
| **Concrete GitHub API handlers**                           | **NOT implemented**       | Handlers for `INSTALLATION_REFRESH`, `REPOSITORY_DISCOVERY`, `REPOSITORY_METADATA_SYNC`, `BRANCH_REFRESH`, `ACCESS_REVOCATION` are not yet wired to Octokit + Supabase writes                      |
| **PostgREST RPC for job claiming**                         | **GAP confirmed**         | `orbit_private.claim_github_sync_jobs` (in `0007_github_integration.sql`) is in `orbit_private` (not exposed via PostgREST) and lacks a `grant execute ... to service_role` + `public` wrapper RPC |

## 2. Deployment Reality

Enqueuing a job into `orbit_private.github_sync_jobs` via `orbit_github_enqueue_webhook` is **not** a completed synchronization. Until:

1. An additive `service_role`-only `public.orbit_github_claim_sync_jobs(...)` wrapper RPC (plus complete/fail/retry transition RPCs) is migrated and verified,
2. Concrete handlers are implemented with installation-token revocation & access revalidation before fetching GitHub metadata, and
3. A scheduled consumer (e.g., Cloudflare Cron Trigger Worker or standalone Node service) is actually deployed and monitored,

webhook synchronization must be honestly classified as **queued only, consumer not deployed**.
