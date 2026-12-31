# Recovery Phase 07 — Production Verification Report

**Date:** 2026-12-31  
**Production Domain:** `https://orbit.lostgit.com`  
**Worker:** `orbit-lostgit-com`  
**Status:** `BLOCKED` (Phase 06 CI gate + authorized Worker redeploy + live Supabase audit + live GitHub App credentials still pending)

## 1. Live Endpoints Observed (Read-Only, 2026-12-31)

| Endpoint                                             | Observed Response Summary                                                                                                                                            | Implication                                                                                                            |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `GET https://orbit.lostgit.com/api/v1/health/ready`  | `status: "degraded"`, `schemaTarget: "0011_self_host_and_operations"`, `mode: "local-dev"`, `checks.auth: "not_configured"`, `checks.untrustedExecution: "disabled"` | **Outdated Worker deployed.** Neither Phase 01–05 (`51e3374`) nor Phase 06/07 changes are live on `orbit.lostgit.com`. |
| `GET https://orbit.lostgit.com/api/v1/github/status` | `state: "PARTIALLY_CONFIGURED"`, `appSlug: "orbit-by-lostgit"`, `missing: ["GITHUB_APP_PRIVATE_KEY"]`, `issues: []`                                                  | `GITHUB_APP_PRIVATE_KEY` secret is missing or not exposed to the deployed Worker.                                      |

## 2. Deployment Gate Rule

Production deployment of Phase 07 code remains **strictly blocked** until:

1. Recovery Phase 06 is committed, pushed, and passes **`9/9` + `ci-gate`** on GitHub Actions (especially `macos-latest` integration tests).
2. Read-only database audit [`supabase/verification/production-readonly-audit.sql`](file:///c:/Users/HP%20OC/Desktop/orbit.lostgit.com/supabase/verification/production-readonly-audit.sql) confirms `0013` and `0014` are present in production.
3. Cloudflare Worker secrets (`GITHUB_APP_PRIVATE_KEY`, `SUPABASE_SECRET_KEY`, `GITHUB_APP_CLIENT_SECRET`, `GITHUB_APP_WEBHOOK_SECRET`) are verified in Cloudflare Dashboard without overwriting existing secrets.
4. Explicit owner approval is granted for Worker deployment.

## 3. Post-Deploy Smoke Tests Required (Not Yet Executed)

1. `GET /api/v1/version` returns matching `deployment.commitSha` and `schemaTarget: "0014_security_hardening_and_rls_fixes"`.
2. `GET /api/v1/health/ready` returns `localOnly: false`, `publicRegistration: "disabled"`, `untrustedExecution: "disabled"`, `database.status: "reachable"`, `schema.status: "verified"`.
3. `GET /api/v1/github/status` returns `state: "CONFIGURED"`, `missing: []`, `privateKeyConfigured: true`.
4. Unauthenticated `GET /api/v1/me`, `/api/v1/github/installations`, `/api/v1/github/activity`, `/api/v1/github/imports` return `401 UNAUTHENTICATED`.
5. No secret values or `orbit_private` schema names leak in responses or client JS bundles.
