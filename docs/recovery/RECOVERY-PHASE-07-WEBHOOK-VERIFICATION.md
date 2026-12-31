# Recovery Phase 07 — Webhook Verification Report

**Date:** 2026-12-31  
**Endpoint:** `POST /api/v1/webhooks/github`  
**Status:** `BLOCKED` (code-level verification & unit tests complete; live signed GitHub webhook delivery and deployed queue consumer pending)

## 1. Security Properties Verified in Code

| Check                       | Implementation (`apps/web/src/app/api/v1/webhooks/github/route.ts`)                                                                  | Status              |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ------------------- |
| Missing secret fails closed | Returns `503 GITHUB_NOT_CONFIGURED` when `GITHUB_APP_WEBHOOK_SECRET` unset                                                           | Verified            |
| Required headers enforced   | Checks `X-GitHub-Event`, `X-GitHub-Delivery`, `X-Hub-Signature-256`                                                                  | Verified            |
| Body size limit             | Pre-checks `Content-Length` + actual UTF-8 byte length against `2 MiB`                                                               | Verified            |
| Raw unmodified body HMAC    | Reads `await request.text()` first; verifies via `@octokit/webhooks-methods` `verify()`                                              | Verified            |
| Unsupported event handling  | Allowlisted by `PHASE9_WEBHOOK_EVENT_SET`; returns `202` `{ ignored: true }` without queuing                                         | Verified            |
| Safe integer ID guard       | **Hardened in Phase 07:** checks `Number.isSafeInteger(id) && id > 0` before RPC insert                                              | Verified            |
| Atomic persistence + dedup  | Typed `admin.rpc("orbit_github_enqueue_webhook", ...)` (no `as never` cast) — single Postgres transaction with `FOR UPDATE` row lock | Verified statically |
| Honest persistence failure  | Returns `503 SERVICE_UNAVAILABLE` whenever DB client is absent or RPC fails — never fakes `queued: true`                             | Verified            |
| Duplicate delivery status   | Returns `200 OK` with `duplicate: true, queued: false`                                                                               | Verified            |

## 2. Database Atomicity (`0013_github_private_rpc.sql`)

`public.orbit_github_enqueue_webhook` inserts into `orbit_private.github_webhook_deliveries`, locks the row `FOR UPDATE`, checks `orbit_private.github_sync_jobs.dedup_key`, inserts the job if absent, and marks the delivery `QUEUED` inside one transaction.

## 3. Remaining Live Verification Required

1. Apply/confirm migration `0013_github_private_rpc.sql` in production (read-only audit).
2. Configure `GITHUB_APP_WEBHOOK_SECRET` + `GITHUB_APP_PRIVATE_KEY` in Cloudflare Worker secrets and redeploy.
3. Send a real signed GitHub App delivery (`ping`, `installation`, `push`) and confirm row insertion in `orbit_private.github_webhook_deliveries` and `orbit_private.github_sync_jobs`.
4. Replay the same `X-GitHub-Delivery` ID and confirm HTTP `200` `duplicate: true, queued: false` with zero duplicate job rows.
5. Send a tampered signature and confirm HTTP `401 INVALID_WEBHOOK_SIGNATURE`.
6. Deploy a background sync consumer (see [`RECOVERY-PHASE-07-SYNC-WORKER.md`](file:///c:/Users/HP%20OC/Desktop/orbit.lostgit.com/docs/recovery/RECOVERY-PHASE-07-SYNC-WORKER.md)) — queued jobs are **not** yet processed automatically.
