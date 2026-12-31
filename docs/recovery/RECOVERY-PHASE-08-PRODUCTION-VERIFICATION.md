# Recovery Phase 08 — Production Verification Report

**Date:** 2026-12-31  
**Production Domain:** `https://orbit.lostgit.com`  
**Worker:** `orbit-lostgit-com`  
**Gate 08-I / 08-R Verdict:** `BLOCKED` (deployed Worker is outdated; Phase 06 CI gate, `GITHUB_APP_PRIVATE_KEY` secret, and authorized redeploy remain pending)

## 1. Live Production Evidence (Read-Only, 2026-12-31)

| Endpoint                                             | Observed State                                                                                                                                                       | Finding                                                                                                      |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `GET https://orbit.lostgit.com/api/v1/health/ready`  | `status: "degraded"`, `schemaTarget: "0011_self_host_and_operations"`, `mode: "local-dev"`, `checks.auth: "not_configured"`, `checks.untrustedExecution: "disabled"` | Outdated Worker bundle deployed (neither `51e3374` nor Phase 06–08 edits are live)                           |
| `GET https://orbit.lostgit.com/api/v1/github/status` | `state: "PARTIALLY_CONFIGURED"`, `appSlug: "orbit-by-lostgit"`, `missing: ["GITHUB_APP_PRIVATE_KEY"]`                                                                | Private key secret missing or unbound on deployed Worker                                                     |
| HTTP Security Headers (Phase 08 edits)               | Added locally in `next.config.ts`, `proxy.ts`, and `public/_headers`                                                                                                 | **Not yet live** on `https://orbit.lostgit.com`; verify live headers & CSP Report-Only after approved deploy |

## 2. Local Verification Passed

- `pnpm typecheck:web` exit `0` (after clearing stale `.next/types`)
- `pnpm lint:web` exit `0`
- `pnpm build:web` exit `0` (`176/176` static pages)
- `pnpm test:web:e2e` (see exact result in `RECOVERY-PHASE-08-REPORT.md`)
- `pnpm run cf:build` exit `0`

## 3. Post-Deploy Checks Required Before Removing `BLOCKED`

1. Verify `GET /api/v1/version` reports the exact tested `commitSha` and `schemaTarget: "0014_security_hardening_and_rls_fixes"`.
2. Verify `GET /api/v1/health/ready` reports `localOnly: false`, `publicRegistration: "disabled"`, `untrustedExecution: "disabled"`, `database.status: "reachable"`, `schema.status: "verified"`.
3. Verify `GET /api/v1/github/status` reports `state: "CONFIGURED"`, `missing: []`.
4. Confirm live HTTP response headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `Strict-Transport-Security` without `includeSubDomains`/`preload`, `Content-Security-Policy-Report-Only`) on both HTML and API routes without breaking hydration or OAuth flows.
