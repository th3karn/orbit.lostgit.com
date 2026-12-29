# Orbit Phase 14 — Status & Baseline Audit

**Date:** 2026-12-29  
**Specification:** [Orbit-Phase-14-Antigravity.md](../Orbit-Phase-14-Antigravity.md) (provided in user request)  
**Host platform:** Microsoft Windows NT 10.0.26300.0 (Windows 11 x64), `node v26.7.0`, `pnpm 12.31.0`

## 1. Host & External Prerequisites

| Prerequisite                      | Status           | Notes                                                                                    |
| --------------------------------- | ---------------- | ---------------------------------------------------------------------------------------- |
| Existing payment provider in repo | `NONE`           | Zero Stripe/Razorpay/payment packages existed prior to Phase 14                          |
| `RAZORPAY_*` sandbox credentials  | `NOT_CONFIGURED` | No `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, or `RAZORPAY_WEBHOOK_SECRET` set            |
| `docker` / `supabase` / `psql`    | `MISSING`        | Live PostgreSQL concurrency/RLS test gate (`pnpm test:billing:db`) **BLOCKED**           |
| Local `@orbit/billing` + Vitest   | `AVAILABLE`      | Deterministic CI adapter & full concurrency/metering/webhook/reconcile tests run offline |
| Offline CLI / Desktop / Self-host | `AVAILABLE`      | Remain 100% free with zero billing account or payment SDK lookups                        |

## 2. Existing Infrastructure Trace

| Flow                           | Source                                                                                                     | Relevant Billing Hook                                                                                                         |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Tenant & Membership Identity   | `supabase/migrations/0003_organizations_and_teams.sql`, `packages/auth/src/roles.ts`                       | `organization_id` (`OWNER`/`ADMIN`/`MEMBER`/`VIEWER`); dedicated `billing:*` perms added separately from `instance_operators` |
| Phase 10 Cloud Workspaces      | `packages/cloud-contracts`, `services/workspace-orchestrator`, `/api/v1/workspaces/[id]/usage`             | Active runtime intervals; stopped on suspension/termination                                                                   |
| Phase 12 Remote Builds & Cache | `services/build-worker`, `supabase/migrations/0010_remote_builds_and_caching.sql`                          | Billable running seconds excluding queue time, full cache hits (`cacheOutcome === "HIT"`), and duplicate completion events    |
| Phase 13 Self-Hosting          | `packages/self-host`, `scripts/self-host/cli.mjs`, `supabase/migrations/0011_self_host_and_operations.sql` | Operates completely without a LostGit billing account; `storage_class_snapshots` stays local                                  |

## 4. Gate Verification Matrix

| Gate                                                  | Status    | Evidence / Scope                                                                                                     |
| ----------------------------------------------------- | --------- | -------------------------------------------------------------------------------------------------------------------- |
| Atomic quota reservation (2 × 45s on 60s left)        | `PASS`    | Exactly 1 succeeds; 30s settle leaves 30s available (`packages/billing/tests/billing-acceptance.test.ts`)            |
| Duplicate completion (20× replay)                     | `PASS`    | 1 ledger entry, zero negative reservation balance                                                                    |
| Full cache hit & infra failure                        | `PASS`    | 0 billable build seconds; full reservation released                                                                  |
| Storage byte-seconds integration                      | `PASS`    | 1 GiB × 30 min + 3 GiB × 30 min = exact `2` GiB-hours (`bigint` math)                                                |
| Period boundary split (midnight UTC)                  | `PASS`    | 60s crossing `2026-12-31T23:59:30Z → 2027-01-01T00:00:30Z` splits `30s + 30s`                                        |
| Spending cap (2 × 70 on 100 left)                     | `PASS`    | Exactly 1 succeeds; second denied with `SPENDING_CAP_EXCEEDED`                                                       |
| Closed checkout tab, duplicates & reversed events     | `PASS`    | Valid webhook activates `org_a` once; duplicate ignored; stale event never regresses; `org_b` untouched              |
| Forged return / invalid webhook signature             | `PASS`    | Rejected with `INVALID_WEBHOOK_SIGNATURE`; zero entitlement or payment changes                                       |
| Razorpay Test Mode guard & HMAC verification          | `PASS`    | `rzp_live_` rejected; checkout & raw-body webhook HMAC verified; unmapped plans hide checkout                        |
| Stale lease rejection & threshold dedup               | `PASS`    | Superseded generation rejected (`STALE_LEASE_GENERATION`); 80% notification emitted once                             |
| Reconciliation (`--dry-run` & `--apply`)              | `PASS`    | `scripts/billing/reconcile.mjs` clean on baseline; `--simulate-drift --apply` detected delta `-30` and corrected `1` |
| Migration static security checks (`0001..0012`)       | `PASS`    | `@orbit/auth` (`10/10`): RLS enabled, `set search_path = ''` on all `SECURITY DEFINER` fns, zero hardcoded secrets   |
| Offline CLI / Desktop / Self-host boundary            | `PASS`    | Zero billing lookups or payment SDK imports in CLI, Desktop (`vite build 2.19s`), or `scripts/self-host/`            |
| Web build, lint, typecheck & Playwright E2E           | `PASS`    | `lint:web`, `typecheck:web`, `build:web` (`176/176` static pages), `test:web:e2e` (`12/12`, `50.4s`)                 |
| Live PostgreSQL concurrency / RLS (`test:billing:db`) | `BLOCKED` | `docker`, `supabase` CLI, and `psql` absent on workstation                                                           |
| Live Razorpay Test Mode sandbox API calls             | `BLOCKED` | `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` not configured                                   |
| Rust / Tauri native build                             | `BLOCKED` | MSVC `link.exe` absent on workstation                                                                                |

## 5. Staged Release Plan (Before Live Collection)

1. **Stage 1 (Shadow metering):** Record usage ledger entries and period totals without enforcing denials or collecting charges.
2. **Stage 2 (Quota enforcement, free only):** Enable hard-stop quota denials on hosted free tier with download/export/cleanup preserved.
3. **Stage 3 (Razorpay Test Mode sandbox):** Configure `rzp_test_*` keys + webhook secret + mapped `providerPlanId`s; verify real sandbox webhooks end-to-end.
4. **Stage 4 (Commercial approval):** Finalize tax registrations, GST/invoice numbering, refund policy, proration policy, and profitability-checked pricing before enabling live mode.

## 6. Phase 15 Security & Production Release Handoff Checklist

- Tenant isolation & live PostgreSQL RLS verification across migrations `0001..0012`
- Server-owned price tampering & checkout idempotency test against live Razorpay sandbox
- Duplicate charge / refund reconciliation drill with real sandbox events
- Credential rotation, webhook secret rotation, and secret-scanning audit
- Backup/restore & rollback drill on real Linux Docker host with PostgreSQL dumps
- Dependency audit (`pnpm audit`), Rust MSVC build & signed Tauri installers
- Final legal/commercial sign-off (privacy, terms, tax, pricing, live billing flag)
