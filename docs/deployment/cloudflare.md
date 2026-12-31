# Cloudflare Workers Deployment Guide (`orbit.lostgit.com`)

Orbit's web application (`@orbit/web` in `apps/web`) deploys to **Cloudflare Workers** using **`vinext`** (`1.4.9`), **`@vinext/cloudflare`** (`1.5.1`), **`@cloudflare/vite-plugin`** (`2.2.3`), and **`cf`** (`1.4.0`).

> **Note:** No Docker, VPS, R2, KV, D1, or paid add-on cache Workers are required for initial deployment. Existing Next.js scripts (`pnpm dev:web`, `pnpm build:web`, `pnpm start:web`) remain intact alongside Cloudflare scripts.

## 1. Configuration Ownership Matrix (Conflict-Free Deployment)

`cf@1.4.0` aborts CI uploads (`Aborting the upload operation because of conflicts.`) whenever repository-managed `env` bindings in `apps/web/cloudflare.config.ts` disagree with remote Cloudflare Dashboard settings (`last_deployed_from === "dash"`). **Never** solve this by blindly adding `--force`.

Assign every key a single owner:

| Owner                                                                    | Keys                                                                                                                                                                                                                          | Rules                                                                                                     |
| ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| **Repository (`apps/web/cloudflare.config.ts`)**                         | `ASSETS`, `ORBIT_LOCAL_ONLY="false"`, `ORBIT_PUBLIC_REGISTRATION_ENABLED="false"`, `ORBIT_UNTRUSTED_EXECUTION_ENABLED="false"`, `GITHUB_API_VERSION="2022-11-28"`                                                             | Production defaults only. **Do NOT duplicate or override these keys in Cloudflare Dashboard.**            |
| **Dashboard Build Variables (`Settings → Build → Variables`)**           | `NODE_VERSION` (`24.24.0`), `NEXT_PUBLIC_SITE_URL` (`https://orbit.lostgit.com`), `NEXT_PUBLIC_APP_NAME` (`Orbit`), `NEXT_PUBLIC_GITHUB_REPO_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`         | Public values embedded at build time. Never put secrets in `NEXT_PUBLIC_*`.                               |
| **Dashboard Runtime Secrets & Env (`Settings → Variables and Secrets`)** | `SUPABASE_SECRET_KEY` (Secret), `GITHUB_APP_ID` (Text), `GITHUB_APP_SLUG` (Text), `GITHUB_APP_CLIENT_ID` (Text), `GITHUB_APP_CLIENT_SECRET` (Secret), `GITHUB_APP_PRIVATE_KEY` (Secret), `GITHUB_APP_WEBHOOK_SECRET` (Secret) | Server-only credentials injected at runtime. **Never** add them to `cloudflare.config.ts` or commit them. |

> **Local CLI / Desktop / dev:** Keep `ORBIT_LOCAL_ONLY=true` in your local `.env.local` (or omit Supabase keys). Local CLI and Desktop remain 100% offline-capable regardless of production `cloudflare.config.ts`.

## 2. Resolving `Aborting the upload operation because of conflicts`

1. In Cloudflare Dashboard → **Workers & Pages** → **`orbit-lostgit-com`** → **Settings** → **Variables and Secrets**, check if any repo-owned plain-text key (`ORBIT_LOCAL_ONLY`, `ORBIT_PUBLIC_REGISTRATION_ENABLED`, `ORBIT_UNTRUSTED_EXECUTION_ENABLED`, `GITHUB_API_VERSION`) was added manually with a conflicting value or type.
2. Delete only those duplicate conflicting plain-text keys so `apps/web/cloudflare.config.ts` is the sole owner. **Do NOT delete** `SUPABASE_SECRET_KEY` or `GITHUB_APP_*` secrets.
3. Confirm `NEXT_PUBLIC_*` public variables are present under **Settings → Build → Variables**.
4. Confirm `GITHUB_APP_PRIVATE_KEY` is saved as a **Secret** under **Settings → Variables and Secrets** (runtime — **not** only under Build variables!). Both PKCS#1 (`BEGIN RSA PRIVATE KEY`) and PKCS#8 (`BEGIN PRIVATE KEY`) formats, CRLF/escaped `\n`, and pasted outer quotes are normalized safely by `packages/github/src/env.ts`.
5. Push to `main` (or trigger a fresh Workers Build). Do **not** add `--force` to `pnpm run cf:deploy`.

## 3. Local Commands (Windows PowerShell & Linux)

```powershell
# Install dependencies (frozen lockfile; esbuild + workerd approved in pnpm-workspace.yaml)
pnpm install --frozen-lockfile

# Build @orbit/web internal workspace dependencies only
pnpm run cf:deps

# Build production Cloudflare Worker bundle
pnpm run cf:build

# Preview compiled Cloudflare Worker locally via workerd
pnpm run cf:local
```

> **DX Note:** Run `pnpm typecheck:web` **before** `pnpm run cf:build`. Running `tsc --noEmit` directly after `cf:build` hits stale `apps/web/.next/types/validator.ts` (`TS2305`) until `.next/types` is cleared or `pnpm build:web` regenerates it.

## 4. Cloudflare Workers Builds Dashboard Settings

Connect repository **`th3karn/orbit.lostgit.com`** with these exact settings:

| Field                 | Value                                              |
| --------------------- | -------------------------------------------------- |
| Project / Worker name | `orbit-lostgit-com`                                |
| Production branch     | `main`                                             |
| Root directory        | `/` (repository root)                              |
| Build command         | _(leave empty — deploy command builds internally)_ |
| Deploy command        | `pnpm run cf:deploy`                               |
| Preview command       | `pnpm run cf:preview-deploy`                       |
| Enable Preview builds | `OFF` initially                                    |

## 5. Build Warnings vs Real Deployment Failures

- **Nonfatal warnings:** Vite/Rollup sourcemap warnings, dynamic-import notices, and `vinext` route classification `? Unknown` notices do **not** block Worker deployment.
- **Fatal failures:** `Aborting the upload operation because of conflicts.` (`cf deploy` exit `1`), missing `@orbit/*` `dist/` outputs, or `ERR_PNPM_IGNORED_BUILDS` for `workerd`.

## 6. Readiness & Diagnostic Endpoints

- `GET /api/v1/health` — Process liveness and capabilities (`cloudWorkspacesEnabled: false`).
- `GET /api/v1/health/live` — Minimal liveness probe (`status: "live"`).
- `GET /api/v1/health/ready` — Layered, strictly redacted readiness (`Cache-Control: no-store`). Distinguishes:
  - `process` (`"ok"`)
  - `environment` (`localOnly`, `cloudState`, `supabasePublicConfigured`, `supabaseAdminConfigured`, `siteUrl`)
  - `database.status` (`"not_configured" | "reachable" | "unreachable"`)
  - `schema.status` (`"not_configured" | "unverified" | "verified" | "missing_or_incomplete"`) — never reports `schemaTarget` alone as proof migrations ran
  - `github` (`state`, `missing`, `missingCount`, `issueCount`, `privateKeyConfigured`)
  - `storage.status` (`"not_configured" | "configured"`)
  - `checks.publicRegistration` & `checks.untrustedExecution` (`"disabled"`)
- `GET /api/v1/github/status` — Redacted GitHub App config state (never returns secrets or key contents).

## 7. Custom Domain (`orbit.lostgit.com`) & Rollback

1. **Custom Domain:** Cloudflare Dashboard → **Workers & Pages** → **`orbit-lostgit-com`** → **Settings** → **Domains & Routes** → **Add → Custom Domain → `orbit.lostgit.com`**. Leave unrelated DNS/email records untouched.
2. **Rollback:** Cloudflare Dashboard → **Workers & Pages** → **`orbit-lostgit-com`** → **Deployments** → select last known-good version → **Rollback**, or revert the commit on `main`.

## 8. Supabase & GitHub App Notes

- **Supabase Auth URL Configuration:** Set Site URL to `https://orbit.lostgit.com` and add exact redirect URL `https://orbit.lostgit.com/auth/callback`. Keep `orbit_private` excluded from PostgREST exposed schemas.
- **Migrations:** Test `0013` and `0014` against a disposable database before production using [docs/database/MIGRATION_GUIDE.md](../database/MIGRATION_GUIDE.md).
- **Security:** Rotate `SUPABASE_SERVICE_ROLE_KEY` / `GITHUB_APP_WEBHOOK_SECRET` immediately if ever exposed in screenshots, logs, or chat.
