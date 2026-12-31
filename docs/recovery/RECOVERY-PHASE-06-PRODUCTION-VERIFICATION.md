# Recovery Phase 06 — Production Verification

**Status:** **PENDING AUTHORIZED DEPLOYMENT** (last live responses came from an **older deployment** reporting `schemaTarget: "0011_self_host_and_operations"` and `mode: "local-dev"`).

## Observed Pre-Deploy Live Responses (Reported 31 December 2026)

| Endpoint                                         | Observed Live Result                                                                                                                                                 | Interpretation                                                                                                                                                  |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `https://orbit.lostgit.com/api/v1/health/ready`  | `status: "degraded"`, `schemaTarget: "0011_self_host_and_operations"`, `mode: "local-dev"`, `checks.auth: "not_configured"`, `checks.untrustedExecution: "disabled"` | **Outdated Worker deployed** — commit `51e3374` (which updated `schemaTarget` to `0014` and `ORBIT_LOCAL_ONLY="false"`) is NOT live on `orbit.lostgit.com` yet. |
| `https://orbit.lostgit.com/api/v1/github/status` | `state: "PARTIALLY_CONFIGURED"`, `appSlug: "orbit-by-lostgit"`, `missing: ["GITHUB_APP_PRIVATE_KEY"]`, `issues: []`                                                  | `GITHUB_APP_PRIVATE_KEY` is missing from **Runtime** Secrets in Cloudflare Dashboard.                                                                           |

## Post-Deploy Verification Checklist (Run Only After Approved Deploy)

- `GET https://orbit.lostgit.com/` → `200`
- `GET https://orbit.lostgit.com/doc` → `200`
- `GET https://orbit.lostgit.com/login` → `200`
- `GET https://orbit.lostgit.com/api/v1/health` → `200`
- `GET https://orbit.lostgit.com/api/v1/version` → `200`, `schemaTarget: "0014_security_hardening_and_rls_fixes"`, `deployment.commitSha` (if env provided)
- `GET https://orbit.lostgit.com/api/v1/health/ready` → `200`, `Cache-Control: no-store`, truthful `database.status` & `schema.status`, `publicRegistration: "disabled"`, `untrustedExecution: "disabled"`
- `GET https://orbit.lostgit.com/api/v1/github/status` → `200`, `state: "CONFIGURED"` (after owner adds `GITHUB_APP_PRIVATE_KEY`)

**Phase 07 Carry-Over:** Live Supabase Auth, `supabase_migrations.schema_migrations` reconciliation, RLS tests with two test accounts, encrypted GitHub user-token vault, `/github/setup` ownership binding, and deployed sync worker.
