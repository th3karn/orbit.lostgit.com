# Recovery Phase 08 — Incident Response Runbook

**Date:** 2026-12-31

## 1. Key Diagnostic Endpoints (Redacted, `Cache-Control: no-store`)

- `GET https://orbit.lostgit.com/api/v1/health/ready` — layered readiness (`process`, `environment`, `database`, `schema`, `github`, `storage`, safety gates)
- `GET https://orbit.lostgit.com/api/v1/version` — `schemaTarget`, `deployment.worker`, `deployment.commitSha`
- `GET https://orbit.lostgit.com/api/v1/github/status` — redacted GitHub App configuration state

## 2. Incident Playbooks

1. **Website unavailable (`5xx` / timeout):** Check Cloudflare Dashboard Worker `orbit-lostgit-com` logs & deployment history. Roll back to last known-good version ID if correlated with a recent deploy.
2. **Supabase unavailable / `database.status: "unreachable"`:** Check Supabase project status (Free tier auto-pauses inactive projects). Confirm `NEXT_PUBLIC_SUPABASE_URL` & `SUPABASE_SECRET_KEY` remain intact. Keep local CLI/Desktop guidance visible (local tools unaffected).
3. **GitHub App authentication failure (`missing: ["GITHUB_APP_PRIVATE_KEY"]`):** Verify exact secret name and valid PKCS#1/PKCS#8 PEM in Cloudflare Dashboard secrets without printing values in logs.
4. **Webhook delivery failures / invalid signatures:** Confirm `GITHUB_APP_WEBHOOK_SECRET` matches GitHub App settings. Check `orbit_private.github_webhook_deliveries` and `github_sync_jobs` via read-only audit queries 13–14.
5. **Stalled synchronization jobs:** Note that no background consumer is currently deployed; once deployed, inspect expired leases via audit query 13 (`expired_leases`).
6. **Suspected credential exposure:** Immediately revoke/rotate affected secret (`SUPABASE_SECRET_KEY`, `GITHUB_APP_PRIVATE_KEY`, `GITHUB_APP_CLIENT_SECRET`, `GITHUB_APP_WEBHOOK_SECRET`, or `ORBIT_TOKEN_ENCRYPTION_KEY`) with owner approval; never log or commit the leaked value.
7. **Failed deployment:** Roll back Worker version immediately; confirm `ORBIT_PUBLIC_REGISTRATION_ENABLED=false` and `ORBIT_UNTRUSTED_EXECUTION_ENABLED=false`.
8. **User-reported migration / storage issue:** Direct user to `orbit recover` / transaction journal backup, preserve project files untouched, gather redacted `orbit doctor --json` output, and reproduce only in an isolated `os.tmpdir()` fixture.

## 3. Monitoring Limitation (Honest)

No automated external paging/alerting webhook (e.g., PagerDuty/Slack) is currently wired in this repository. Owner must configure Cloudflare/Supabase native notifications directly.
