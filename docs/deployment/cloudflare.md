# Cloudflare Workers Deployment Guide (`orbit.lostgit.com`)

Orbit's web application (`@orbit/web` in `apps/web`) deploys to **Cloudflare Workers** using **`vinext`** (`1.4.9`), **`@vinext/cloudflare`** (`1.5.1`), **`@cloudflare/vite-plugin`** (`2.2.3`), and **`cf`** (`1.4.0`).

> **Note:** No Docker, VPS, R2, KV, D1, or paid add-on cache Workers are required for initial deployment. Existing Next.js scripts (`pnpm dev:web`, `pnpm build:web`, `pnpm start:web`) remain intact alongside Cloudflare scripts.

## 1. Local Commands (Windows PowerShell & Linux)

```powershell
# Install dependencies (frozen lockfile; esbuild + workerd build scripts approved in pnpm-workspace.yaml)
pnpm install --frozen-lockfile

# Build @orbit/web internal workspace dependencies only (skips CLI/Desktop/Rust)
pnpm run cf:deps

# Build production Cloudflare Worker bundle
pnpm run cf:build

# Preview the compiled Cloudflare Worker locally via workerd
pnpm run cf:local
```

Verify key routes on the local Worker preview URL printed by `pnpm run cf:local`:

- `/` — Homepage
- `/doc` — Documentation
- `/app` — Dashboard
- `/app/storage` — Free browser-local Storage Intelligence viewer
- `/pricing` — Free local-first launch page
- `/api/v1/health` — Liveness & capability status
- `/api/v1/health/ready` — Readiness status (`degraded` when Supabase is absent)
- `/api/v1/github/status` — GitHub App configuration status

## 2. Cloudflare Workers Builds Dashboard Settings

Connect repository **`th3karn/orbit.lostgit.com`** in Cloudflare Workers & Pages with these exact settings:

| Field                 | Value                                              |
| --------------------- | -------------------------------------------------- |
| Project / Worker name | `orbit-lostgit-com`                                |
| Production branch     | `main`                                             |
| Root directory        | `/` (repository root)                              |
| Build command         | _(leave empty — deploy command builds internally)_ |
| Deploy command        | `pnpm run cf:deploy`                               |
| Preview command       | `pnpm run cf:preview-deploy`                       |
| Enable Preview builds | `OFF` initially                                    |

Do **not** use legacy Wrangler commands (`wrangler deploy` / `wrangler.jsonc`) alongside `apps/web/cloudflare.config.ts`.

## 3. Environment Variables & Secrets

### A. Build Variables (`Settings → Build → Variables and secrets`)

| Variable                               | Example Value                                  |
| -------------------------------------- | ---------------------------------------------- |
| `NODE_VERSION`                         | `24.24.0`                                      |
| `NEXT_PUBLIC_SITE_URL`                 | `https://orbit.lostgit.com`                    |
| `NEXT_PUBLIC_APP_NAME`                 | `Orbit`                                        |
| `NEXT_PUBLIC_GITHUB_REPO_URL`          | `https://github.com/th3karn/orbit.lostgit.com` |
| `NEXT_PUBLIC_SUPABASE_URL`             | _(your Supabase project URL, optional)_        |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | _(your Supabase publishable key, optional)_    |

### B. Runtime Variables & Secrets (`Settings → Variables and Secrets`)

Plain-text safe defaults are declared in `apps/web/cloudflare.config.ts` so redeployments retain them (`ORBIT_LOCAL_ONLY="true"`, `ORBIT_PUBLIC_REGISTRATION_ENABLED="false"`, `ORBIT_UNTRUSTED_EXECUTION_ENABLED="false"`, `GITHUB_API_VERSION="2022-11-28"`).

Set secrets strictly in Cloudflare Dashboard (never commit them):

- `SUPABASE_SECRET_KEY` (Secret) — optional for local-only mode
- `GITHUB_APP_ID`, `GITHUB_APP_SLUG`, `GITHUB_APP_CLIENT_ID` (Text) — optional
- `GITHUB_APP_CLIENT_SECRET`, `GITHUB_APP_PRIVATE_KEY`, `GITHUB_APP_WEBHOOK_SECRET` (Secret) — optional

> **Security:** If a GitHub webhook secret was ever exposed in a screenshot or chat, rotate it immediately:
>
> ```powershell
> node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
> ```
>
> Update both the GitHub App settings and Cloudflare Dashboard.

## 4. Custom Domain (`orbit.lostgit.com`)

1. Cloudflare Dashboard → **Workers & Pages** → **`orbit-lostgit-com`** → **Settings** → **Domains & Routes**.
2. Click **Add** → **Custom Domain** → enter `orbit.lostgit.com`.
3. Leave existing `lostgit.com`, `www.lostgit.com`, and email DNS records untouched.
4. Wait for DNS & TLS activation, then test `https://orbit.lostgit.com/api/v1/health`.

## 5. Supabase & GitHub App Notes

- **Supabase Auth URL Configuration:** Set Site URL to `https://orbit.lostgit.com` and add exact redirect URL `https://orbit.lostgit.com/auth/callback`. Temporarily disable automatic production DB deploys in Supabase until migrations are reviewed.
- **GitHub App:** `/github/callback` does not trust `?installation_id=` without session verification. Note that live repository listing/import persistence and webhook database writes remain **incomplete** until wired to live Supabase — keep the GitHub App private during initial free-beta launch.
- **CI Validation:** `.github/workflows/cloudflare-validation.yml` validates the Cloudflare build on PRs and pushes **without** requiring Cloudflare API tokens. Cloudflare Workers Builds performs actual deployments from `main`.

## 6. Rollback Procedure

1. Cloudflare Dashboard → **Workers & Pages** → **`orbit-lostgit-com`** → **Deployments**.
2. Select the last known-good version → **Rollback**.
3. If caused by a bad commit on `main`, revert the commit and push to trigger a clean rebuild.

## 7. Troubleshooting

- **`ERR_PNPM_IGNORED_BUILDS` for `workerd`:** Confirm `allowBuilds` in `pnpm-workspace.yaml` contains both `esbuild: true` and `workerd: true`, then run `pnpm install`.
- **Missing `@orbit/*` dist files:** Always run `pnpm run cf:deps` (or `pnpm run cf:build`, which runs `cf:deps` first).
- **Secrets missing in production:** Confirm `Settings → Variables and Secrets` contains runtime secrets — never place private keys in `NEXT_PUBLIC_*` build variables.
