# Fix 05 — Manual Configuration & Secret Rotation Guide

Separate each system below so credentials are never mixed.

## 1. GitHub OAuth App (`Orbit Login`) — Supabase Sign-In Only

- **Homepage URL:** `https://orbit.lostgit.com`
- **Callback URL:** `https://hswgyiyeewjcedmzxxei.supabase.co/auth/v1/callback`
- **Wildcard matching:** Unchecked
- **Device Flow:** Unchecked
- **Rotation:** Generate new Client Secret → paste into Supabase GitHub provider → Save → delete old secret on GitHub.

## 2. GitHub App (`orbit-by-lostgit`) — Repository Integration Only

- **Homepage URL:** `https://orbit.lostgit.com`
- **Callback URLs:** `https://orbit.lostgit.com/github/callback` (and `http://localhost:3000/github/callback` for local dev only)
- **Remove:** `https://hswgyiyeewjcedmzxxei.supabase.co/auth/v1/callback` (belongs strictly to `Orbit Login` OAuth App)
- **Setup URL:** `https://orbit.lostgit.com/github/setup`
- **Request user authorization (OAuth) during installation:** Unchecked
- **Webhook URL:** `https://orbit.lostgit.com/api/v1/webhooks/github`
- **Webhook events:** `push`, `repository`, `installation`, `installation_repositories`, `github_app_authorization`, `ping`
- **Webhook secret rotation:** Generate new random 32-byte secret → update Cloudflare Dashboard Secret `GITHUB_APP_WEBHOOK_SECRET` → update GitHub App Webhook secret → verify `ping` delivery returns `202`.

## 3. Supabase Auth Settings

- **Site URL:** `https://orbit.lostgit.com`
- **Redirect URLs:** Keep `https://orbit.lostgit.com/**`; remove redundant `/github/callback` and `supabase.co/auth/v1/callback` entries from Supabase.
- **GitHub Provider:** Uses `Orbit Login` OAuth App Client ID/Secret (never `orbit-by-lostgit` `Iv23...`).

## 4. Cloudflare Worker Secrets (`orbit-lostgit-com`)

Keep all 12 non-secret vars mirrored in `apps/web/cloudflare.config.ts`. Add the following **server-only Secret** (never a `var` or `NEXT_PUBLIC_*`):

- `ORBIT_TOKEN_ENCRYPTION_KEY`: 32-byte random key (64 hex chars or base64url). Generate locally with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` — never paste real values into chat or Git.
- Optional rotation vars:
  - `ORBIT_TOKEN_ENCRYPTION_KEY_ID` (default `k1`, bump to `k2` during rotation)
  - `ORBIT_TOKEN_ENCRYPTION_PREVIOUS_KEYS` (`k1:<oldKey>` during migration window)

**Rotation procedure:** Add old key to `ORBIT_TOKEN_ENCRYPTION_PREVIOUS_KEYS`, bump `ORBIT_TOKEN_ENCRYPTION_KEY_ID`, deploy new `ORBIT_TOKEN_ENCRYPTION_KEY`, let existing tokens refresh/re-encrypt, then remove the old key.

## 5. Cloudflare Scheduled Sync Consumer

Deploy `@orbit/github-sync` as a separate scheduled Worker (or Cron Trigger invoking `runWorkerBatch` with `createPostgrestSyncQueueStore`) running every 1–5 minutes with:

- Secrets: `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SECRET_KEY` (or `SUPABASE_SERVICE_ROLE_KEY`), `GITHUB_APP_*`, `ORBIT_TOKEN_ENCRYPTION_KEY`.
- Never expose an unauthenticated public HTTP endpoint to trigger job processing.
