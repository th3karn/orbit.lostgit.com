# Fix 05 — Rollback Procedures

## 1. Application Rollback (Cloudflare Workers)

- Roll back `orbit-lostgit-com` to the prior known-good Worker deployment (`809d49f`) from Cloudflare Dashboard → **Workers & Pages → orbit-lostgit-com → Deployments → Rollback**.
- Supabase GitHub OAuth login and `/app` profile remain fully functional on `809d49f`.

## 2. Disabling GitHub App Integration Safely (Zero Downtime)

- Remove `ORBIT_TOKEN_ENCRYPTION_KEY` from Worker Secrets to fail closed on new GitHub App connections and credential decryption while keeping Supabase login, dashboard, CLI, and Desktop completely unaffected.
- Optionally disable the scheduled sync Worker Cron Trigger to pause background job claims immediately without losing queued rows in `orbit_private.github_sync_jobs`.

## 3. Database Migration Notes (`0015`–`0017`)

- All three migrations are **additive** (`CREATE TABLE IF NOT EXISTS`, `CREATE OR REPLACE FUNCTION`, column/table grants).
- Do **not** drop production tables or run `supabase db reset`.
- If `0017` private repository visibility checks unexpectedly hide legitimate repositories, inspect `public.github_user_repository_access` rows first and trigger repository rediscovery (`syncInstallationRepositoriesForUser`) before altering any RLS policy.
- If `0016` credentials need emergency invalidation, execute `select public.orbit_github_revoke_user_credentials('<user-uuid>', null);` (as `service_role` / SQL Editor) or have the user click **Disconnect**.
