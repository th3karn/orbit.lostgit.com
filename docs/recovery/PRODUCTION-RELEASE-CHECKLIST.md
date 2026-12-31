# Orbit Free Public Release Checklist & Operations Runbook

## 1. Pre-Release Gates (Must Pass Before Opening Public Release)

- [ ] Add approved root **`LICENSE`** file (clears `Orbit Core` / `Orbit CLI` `HOLD` in `pnpm check:release`).
- [ ] Commit and push Phases 01–05 changes; verify green GitHub Actions across **Windows, Linux, and macOS** (`ci.yml` + `cloudflare-validation.yml`).
- [ ] Add global HTTP security headers (`apps/web/public/_headers` or `apps/web/next.config.ts`) and triage `fflate` moderate advisory (`GHSA-px8p-9vwx-vf98`).
- [ ] Reconcile Cloudflare Dashboard variables (remove duplicate plain-text overrides of `ORBIT_LOCAL_ONLY`, `ORBIT_PUBLIC_REGISTRATION_ENABLED`, `ORBIT_UNTRUSTED_EXECUTION_ENABLED`, `GITHUB_API_VERSION`; preserve secrets; add `GITHUB_APP_PRIVATE_KEY` as Runtime Secret).
- [ ] Rotate any credential previously exposed in screenshots (`SUPABASE_SERVICE_ROLE_KEY`, `GITHUB_APP_WEBHOOK_SECRET`).
- [ ] Run [production-readonly-audit.sql](../../supabase/verification/production-readonly-audit.sql) in Supabase SQL Editor and confirm schema matches `0001`–`0014`.
- [ ] Run `ORBIT_DISPOSABLE_DB_URL=... pnpm test:rls` and the 2-connection sole-owner race test on a disposable database.
- [ ] Reconcile `supabase_migrations.schema_migrations` **only** after equivalence is proven and explicitly approved.
- [ ] Verify live `https://orbit.lostgit.com/api/v1/health/ready` shows `database.status: "reachable"`, `schema.status: "verified"`, `publicRegistration: "disabled"`, `untrustedExecution: "disabled"`.
- [ ] Keep **paid billing disabled**, **no unlimited free cloud promises**, and **public registration disabled** until live auth/security checks pass and owner approves.

## 2. Production Observability

- **Liveness:** `GET /api/v1/health/live` (`status: "live"`)
- **Capabilities:** `GET /api/v1/health` (`version`, `phase`, `cloudState`)
- **Readiness:** `GET /api/v1/health/ready` (`Cache-Control: no-store`, strictly redacted layers: `process`, `environment`, `database`, `schema`, `github`, `storage`, `deployment.commitSha`)
- **GitHub Status:** `GET /api/v1/github/status` (redacted, zero secrets)
- **Logs & Traces:** Enabled in `apps/web/cloudflare.config.ts` with `redactQueryString: true`.

## 3. Rollback & Incident Response

1. **Web rollback:** Cloudflare Dashboard → **Workers & Pages** → **`orbit-lostgit-com`** → **Deployments** → **Rollback** to last known-good version, or revert commit on `main`.
2. **Database incident:** Never run `supabase db reset` on production. Apply forward additive corrective migrations (`0015_*.sql`).
3. **Secret leak:** Immediately rotate the affected secret in Supabase / GitHub, update Cloudflare Runtime Secrets, redeploy, and review Supabase Auth / GitHub App delivery logs.
4. **Webhook outage:** Confirm `/api/v1/webhooks/github` returns `503` while degraded; after recovery, redeliver failed events from **GitHub App Settings → Advanced → Recent Deliveries**.
5. **Kill switch:** Keep `ORBIT_PUBLIC_REGISTRATION_ENABLED="false"` and `ORBIT_UNTRUSTED_EXECUTION_ENABLED="false"` in `apps/web/cloudflare.config.ts`.
