# Recovery Phase 06 — Cloudflare Deployment Configuration

- **Worker:** `orbit-lostgit-com`
- **Production Domain:** `https://orbit.lostgit.com`
- **Adapter:** `vinext@1.4.9`, `@vinext/cloudflare@1.5.1`, `@cloudflare/vite-plugin@2.2.3`, `cf@1.4.0`
- **Config File:** `apps/web/cloudflare.config.ts` (no Wrangler config duplication, no Dockerfile)
- **Workers Builds Settings:** Root `/`, Branch `main`, Build command empty, Deploy command `pnpm run cf:deploy`, Preview command `pnpm run cf:preview-deploy` (do **not** add `--force`).

## Single-Owner Environment Split

| Owner                           | Variables                                                                                                                                                                                                |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/web/cloudflare.config.ts` | `ASSETS`, `ORBIT_LOCAL_ONLY="false"`, `ORBIT_PUBLIC_REGISTRATION_ENABLED="false"`, `ORBIT_UNTRUSTED_EXECUTION_ENABLED="false"`, `GITHUB_API_VERSION="2022-11-28"`                                        |
| Dashboard Build Variables       | `NODE_VERSION`, `NEXT_PUBLIC_SITE_URL=https://orbit.lostgit.com`, `NEXT_PUBLIC_APP_NAME=Orbit`, `NEXT_PUBLIC_GITHUB_REPO_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`        |
| Dashboard Runtime Secrets & Env | `SUPABASE_SECRET_KEY` (Secret), `GITHUB_APP_ID`, `GITHUB_APP_SLUG`, `GITHUB_APP_CLIENT_ID`, `GITHUB_APP_CLIENT_SECRET` (Secret), `GITHUB_APP_PRIVATE_KEY` (Secret), `GITHUB_APP_WEBHOOK_SECRET` (Secret) |

Remove any manual duplicate plain-text overrides for the 4 repo-owned keys in Cloudflare Dashboard (keep secrets untouched) before deploying so `cf@1.4.0` strict check succeeds without `--force`.
