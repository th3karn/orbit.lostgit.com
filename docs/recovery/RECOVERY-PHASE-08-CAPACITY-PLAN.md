# Recovery Phase 08 — Free Public Beta Capacity & Abuse Controls

**Date:** 2026-12-31  
**Gate 08-J Verdict:** `BLOCKED` (safety gates exist in code/config; account-level provider quotas and runtime rate limiting/CAPTCHA remain to be configured before enabling public registration)

## 1. Cost-Control Architecture (Zero Mandatory Paid Infrastructure)

- **Local-first default:** Orbit CLI and Desktop run entirely on the developer's machine with **zero cloud cost** per user.
- **Safety gates enforced in [`apps/web/cloudflare.config.ts`](file:///c:/Users/HP%20OC/Desktop/orbit.lostgit.com/apps/web/cloudflare.config.ts):**
  - `ORBIT_LOCAL_ONLY: "false"` (production web mode; local CLI/Desktop unaffected)
  - `ORBIT_PUBLIC_REGISTRATION_ENABLED: "false"` (keeps public signup closed until abuse controls are ready)
  - `ORBIT_UNTRUSTED_EXECUTION_ENABLED: "false"` (keeps remote untrusted code execution disabled)
- **Billing / R2 / Cloud Workspace execution:** Kept disabled/optional for the free beta — no paid servers or mandatory billing platform required.

## 2. Provider Free-Tier Limits to Monitor (Owner Must Verify Current Account Quotas)

Do **not** treat free-tier allocations as permanent or hard spending caps without verifying account settings:

- **Cloudflare Workers:** requests/day, CPU ms/invocation, Worker bundle size, log retention.
- **Supabase:** database size, egress bandwidth, MAUs, auth rate limits, connection pooling, storage size, inactivity pause behavior (Free tier pauses inactive projects).
- **GitHub App API:** installation/user rate limits (`x-ratelimit-remaining`, `retry-after`), already respected by `services/github-sync/src/worker.ts`.

## 3. Abuse Controls & Emergency Kill Switches

| Control                                                              | Current Status               | Notes                                                                |
| -------------------------------------------------------------------- | ---------------------------- | -------------------------------------------------------------------- |
| Public registration toggle (`ORBIT_PUBLIC_REGISTRATION_ENABLED`)     | **Disabled** (`"false"`)     | Emergency kill switch                                                |
| Untrusted execution toggle (`ORBIT_UNTRUSTED_EXECUTION_ENABLED`)     | **Disabled** (`"false"`)     | Emergency kill switch                                                |
| Webhook payload cap                                                  | Enforced (`2 MiB`)           | In `apps/web/src/app/api/v1/webhooks/github/route.ts`                |
| Worker retry cap                                                     | Enforced (`maxAttempts = 5`) | Exponential backoff + `DEAD_LETTER`                                  |
| Automated bot/CAPTCHA protection (e.g., Turnstile)                   | **Not wired yet**            | Recommended before flipping `ORBIT_PUBLIC_REGISTRATION_ENABLED=true` |
| Per-IP / per-user API rate limiting (Cloudflare WAF/Rate Limit rule) | **Not verified**             | Owner should configure at Cloudflare edge before public beta         |
