# Orbit Production Recovery — Phase 02 Report

**Repository:** `https://github.com/th3karn/orbit.lostgit.com`  
**Production URL:** `https://orbit.lostgit.com`  
**Worker Name:** `orbit-lostgit-com`  
**Phase:** Production Recovery Phase 02 — Cloudflare Deployment & Runtime Configuration  
**Decision:** **BLOCKED (awaiting Phase 01 CI pass, Dashboard reconciliation of `GITHUB_APP_PRIVATE_KEY` & repo-owned keys, and live deploy approval)**

All Phase 02 repository-side fixes, PEM normalization hardening, layered redacted readiness diagnostics, documentation, and local validations are implemented and ready. No production deployment (`cf:deploy`) was executed and `--force` was **not** added.

---

## 1. Precondition Check

- **Phase 01 status:** Local repairs passed; remote GitHub Actions `CI` (`ubuntu-latest`, `windows-latest`, `macos-latest`) has **not** yet run on the Phase 01 fixes (`2bab069` is still latest on GitHub). Phase 02 local preparations are complete, but live deployment must wait for Phase 01 CI pass + explicit deployment approval.

---

## 2. Installed Cloudflare / Vinext Toolchain

- `vinext`: `1.4.9`
- `@vinext/cloudflare`: `1.5.1`
- `@cloudflare/vite-plugin`: `2.2.3`
- `cf`: `1.4.0`

**Root cause of `Aborting the upload operation because of conflicts.` (verified directly in `cf@1.4.0` `dist/deploy-input-708c73ce.mjs` and `dist/upload-error-79b56249.mjs`):**

- `cf deploy` runs with `strict: !force` in CI and `keepVars: false` by default.
- When `last_deployed_from === "dash"`, any mismatch between `apps/web/cloudflare.config.ts` `env` bindings and remote Cloudflare Dashboard variables triggers a strict abort instead of silently overwriting remote settings.
- In addition, `apps/web/cloudflare.config.ts` previously set `ORBIT_LOCAL_ONLY: bindings.text("true")`, which forced production `/api/v1/health/ready` to report `checks.auth: "not_configured"` and `mode: "local-dev"` even with Supabase configured.

**Root cause of `GITHUB_APP_PRIVATE_KEY` reported as missing (observed in live screenshot of `https://orbit.lostgit.com/api/v1/github/status`):**

- Live response: `state: "PARTIALLY_CONFIGURED"`, `appSlug: "orbit-by-lostgit"`, `missing: ["GITHUB_APP_PRIVATE_KEY"]`, `issues: []`.
- Because `issues` is empty (not `MISCONFIGURED`), the deployed Worker runtime literally receives an empty/unset `GITHUB_APP_PRIVATE_KEY` (typically placed only under **Build** variables instead of **Runtime** secrets, or not redeployed after adding).
- `normalizePrivateKeyPem()` in `packages/github/src/env.ts` was also hardened to safely strip matching surrounding quotes, normalize `\\r\\n`/`\r\n`/`\\n` → `\n`, and validate matching PKCS#1 RSA (`BEGIN RSA PRIVATE KEY`) or PKCS#8 (`BEGIN PRIVATE KEY`) headers without ever logging key contents.

---

## 3. Exact Files Modified / Created

- [apps/web/cloudflare.config.ts](../../apps/web/cloudflare.config.ts) — Changed `ORBIT_LOCAL_ONLY` from `"true"` to `"false"` for production while keeping `ORBIT_PUBLIC_REGISTRATION_ENABLED="false"`, `ORBIT_UNTRUSTED_EXECUTION_ENABLED="false"`, and `GITHUB_API_VERSION="2022-11-28"`. Documented clear single-owner separation between repo-owned defaults, Dashboard Build Variables, and Dashboard Runtime Secrets.
- [packages/github/src/env.ts](../../packages/github/src/env.ts) — Hardened `normalizePrivateKeyPem()` (quotes, CRLF, escaped newlines, PKCS#1 RSA & PKCS#8 validation, zero secret logging).
- [packages/github/tests/github-integration.test.ts](../../packages/github/tests/github-integration.test.ts) — Added regression tests for quoted, escaped, CRLF, PKCS#1 RSA, PKCS#8, truncated, and empty PEM keys plus secret-omission check on `toPublicGitHubEnvStatus()`.
- [apps/web/src/app/api/v1/health/ready/route.ts](../../apps/web/src/app/api/v1/health/ready/route.ts) — Rebuilt with `Cache-Control: no-store` and layered, strictly redacted diagnostics distinguishing: `process`, `environment`, `database.status`, `schema.status` (read-only live probes against `profiles` and `0013`/`0014` RPCs — never claiming `schemaTarget` alone proves migrations ran), `github`, `storage`, `deployment` (`worker`, `commitSha`), and safety gates (`publicRegistration`, `untrustedExecution`).
- [tests/e2e/web.spec.ts](../../tests/e2e/web.spec.ts) — Updated `/api/v1/health/ready` assertion to verify `schemaTarget === "0014_security_hardening_and_rls_fixes"`, `schema.status === "not_configured"`, `database.status === "not_configured"`, and both safety gates `"disabled"`.
- [docs/deployment/cloudflare.md](../deployment/cloudflare.md) — Added complete configuration ownership matrix, conflict-resolution procedure (no blind `--force`), `GITHUB_APP_PRIVATE_KEY` runtime check, warning classification, and rollback guide.
- [docs/recovery/PHASE-02-REPORT.md](PHASE-02-REPORT.md) (this report).

---

## 4. Redacted Environment Status Matrix

| Variable                                                   | Intended Location (Single Owner)        | Live Screenshot Status       | Notes                                                      |
| ---------------------------------------------------------- | --------------------------------------- | ---------------------------- | ---------------------------------------------------------- |
| `ORBIT_LOCAL_ONLY`                                         | `cloudflare.config.ts` (`"false"`)      | Was `"true"`                 | Fixed locally to `"false"`; remove duplicate Dash override |
| `ORBIT_PUBLIC_REGISTRATION_ENABLED`                        | `cloudflare.config.ts` (`"false"`)      | `"disabled"`                 | Safety gate kept disabled                                  |
| `ORBIT_UNTRUSTED_EXECUTION_ENABLED`                        | `cloudflare.config.ts` (`"false"`)      | `"disabled"`                 | Safety gate kept disabled                                  |
| `GITHUB_API_VERSION`                                       | `cloudflare.config.ts` (`"2022-11-28"`) | `"2022-11-28"`               | Verified in live `/api/v1/github/status`                   |
| `NEXT_PUBLIC_SITE_URL`                                     | Dashboard Build Variables               | Set externally               | Must equal `https://orbit.lostgit.com`                     |
| `NEXT_PUBLIC_APP_NAME`                                     | Dashboard Build Variables               | Set externally               | `Orbit`                                                    |
| `NEXT_PUBLIC_GITHUB_REPO_URL`                              | Dashboard Build Variables               | Set externally               | `https://github.com/th3karn/orbit.lostgit.com`             |
| `NEXT_PUBLIC_SUPABASE_URL`                                 | Dashboard Build Variables               | Hidden by `LOCAL_ONLY`       | Re-verify after `ORBIT_LOCAL_ONLY=false` deploy            |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`                     | Dashboard Build Variables               | Hidden by `LOCAL_ONLY`       | Re-verify after `ORBIT_LOCAL_ONLY=false` deploy            |
| `SUPABASE_SECRET_KEY`                                      | Dashboard Runtime Secret                | Redacted / unverified        | Ensure marked **Secret**; rotate if ever exposed           |
| `GITHUB_APP_ID`, `GITHUB_APP_SLUG`, `GITHUB_APP_CLIENT_ID` | Dashboard Runtime Env                   | Present (`orbit-by-lostgit`) | Confirmed via `/api/v1/github/status`                      |
| `GITHUB_APP_CLIENT_SECRET`, `GITHUB_APP_WEBHOOK_SECRET`    | Dashboard Runtime Secret                | Present                      | Confirmed not in `missing`                                 |
| `GITHUB_APP_PRIVATE_KEY`                                   | Dashboard Runtime Secret                | **MISSING**                  | Add under **Runtime** Secrets (not Build only)             |

---

## 5. Build Warnings Classification

- **Nonfatal:** Rollup/Vite sourcemap warnings, dynamic-import notices, and `vinext` route classification `? Unknown` notices do **not** block Worker upload.
- **Fatal:** `Aborting the upload operation because of conflicts.` (`cf deploy` exit `1`) caused by repository vs remote Dashboard variable mismatch.

---

## 6. Local Validation Results

| Command / Check                                              | Result   | Details                                                                                                                                                                                                                                                                                                        |
| ------------------------------------------------------------ | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@orbit/github` build / test / lint / typecheck              | **PASS** | `12/12` tests (incl. new PEM normalization & secret-omission tests)                                                                                                                                                                                                                                            |
| `pnpm lint:web` & `pnpm typecheck:web` (clean `.next/types`) | **PASS** | `0` errors                                                                                                                                                                                                                                                                                                     |
| `pnpm test:web:unit`                                         | **PASS** | `3/3` passed                                                                                                                                                                                                                                                                                                   |
| `pnpm build:web`                                             | **PASS** | Next.js `16.5.3` Turbopack (`176` routes)                                                                                                                                                                                                                                                                      |
| `pnpm test:web:e2e`                                          | **PASS** | `12/12` Playwright tests passed (with updated layered `/api/v1/health/ready` checks)                                                                                                                                                                                                                           |
| `pnpm run cf:build`                                          | **PASS** | Clean `vinext` Cloudflare Worker bundle                                                                                                                                                                                                                                                                        |
| `pnpm format:check`                                          | **PASS** | All matched files formatted                                                                                                                                                                                                                                                                                    |
| Local `workerd` preview (`127.0.0.1:8788`)                   | **PASS** | `/`, `/doc`, `/login`, `/app` `200`; `/api/v1/health` `cloudState: "CLOUD_NOT_CONFIGURED"`; `/api/v1/health/ready` `no-store`, `localOnly: false`, `database.status: "not_configured"`, `schema.status: "not_configured"`, `publicRegistration: "disabled"`, `untrustedExecution: "disabled"`. Daemon stopped. |

---

## 7. Live Production Status (From User Screenshots Prior to Redeploy)

| Endpoint                                             | Observed Live Result                                                                                                                                                        |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `https://orbit.lostgit.com/api/v1/github/status`     | `200`, `state: "PARTIALLY_CONFIGURED"`, `missing: ["GITHUB_APP_PRIVATE_KEY"]`, `issues: []`, `appSlug: "orbit-by-lostgit"`                                                  |
| `https://orbit.lostgit.com/api/v1/health/ready`      | `200`, `status: "degraded"`, `mode: "local-dev"`, `schemaTarget: "0011_self_host_and_operations"`, `checks.auth: "not_configured"`, `checks.untrustedExecution: "disabled"` |
| Live `/`, `/doc`, `/login`, `/app`, `/api/v1/health` | Not freshly probed from this host (no live deploy performed)                                                                                                                |

---

## 8. Rollback Procedure & Remaining Blockers

- **Rollback:** Cloudflare Dashboard → **Workers & Pages** → **`orbit-lostgit-com`** → **Deployments** → **Rollback** to last known-good version, or revert commit on `main`.
- **Remaining Blockers before Phase 02 Exit Gate passes:**
  1. Phase 01 remote Windows/Linux/macOS CI checks must pass first.
  2. Reconcile duplicate plain-text keys in Cloudflare Dashboard (remove any manual overrides of `ORBIT_LOCAL_ONLY`, `ORBIT_PUBLIC_REGISTRATION_ENABLED`, `ORBIT_UNTRUSTED_EXECUTION_ENABLED`, `GITHUB_API_VERSION` without deleting secrets).
  3. Add `GITHUB_APP_PRIVATE_KEY` as a **Secret** under **Settings → Variables and Secrets** (runtime), and rotate any credential previously exposed in screenshots.
  4. Approve and trigger deployment via push to `main` (Workers Builds), then execute live smoke tests on all 7 endpoints.
