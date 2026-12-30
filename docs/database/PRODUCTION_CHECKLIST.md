# Orbit Production Database & Launch Checklist

Free local-first launch checklist for `https://orbit.lostgit.com`. Do not enable public cloud registration, paid billing, or multi-tenant code execution until all prerequisite gates pass.

## Pre-Migration Gates

- [ ] Read-only table, migration history, and `auth.users` count checks executed in Supabase SQL Editor.
- [ ] Confirmed no unexpected tables from unrelated applications exist in `public` or `orbit_private`.
- [ ] Confirmed `orbit_private` is NOT added to PostgREST exposed schemas.
- [ ] `SUPABASE_SERVICE_ROLE_KEY` / `SUPABASE_SECRET_KEY` rotated if ever exposed in screenshots, logs, or chat, and stored strictly as **Secret** in Cloudflare runtime settings.

## Disposable Database Verification

- [ ] `supabase start && supabase db reset` completed cleanly against local/disposable Postgres (`0001`..`0014`).
- [ ] `supabase/verification/0013_github_private_rpc.sql` passed with `ON_ERROR_STOP=1`.
- [ ] `supabase/verification/0014_security_hardening.sql` passed with `ON_ERROR_STOP=1`.
- [ ] Two-connection concurrent sole-owner demotion test confirmed second session fails.
- [ ] `pnpm db:types` regenerated and `pnpm typecheck` verified green.

## Production Migration Rollout

- [ ] `npx supabase login` and `npx supabase link --project-ref <ref>` completed.
- [ ] `npx supabase migration list --linked` reviewed.
- [ ] `npx supabase db push --linked --dry-run` reviewed with zero destructive statements.
- [ ] Explicit approval recorded before running `npx supabase db push --linked`.
- [ ] Post-push read-only check confirms `0001`..`0014` applied and zero unexpected errors.

## Post-Migration Smoke Tests

- [ ] Auth signup/login creates rows in `profiles`, `user_preferences`, `notification_preferences`, `sync_preferences`.
- [ ] Updating `profiles.account_status` as an authenticated user is rejected (`42501`).
- [ ] Org creation, invite acceptance, workspace creation, and `workspace_members` queries succeed without `42P17`.
- [ ] PAT creation/revocation via `/api/v1/tokens` works without exposing `orbit_private` or `token_hash`.
- [ ] GitHub App connect/callback/setup validates single-use state bound to user, cookie, and operation.
- [ ] GitHub webhook returns `202` only after atomic `orbit_github_enqueue_webhook` commit, `200` on duplicate, and `503` on failure.
- [ ] Cloudflare `/api/v1/health/ready` reports `untrustedExecution: "disabled"`.
- [ ] Billing checkout and payment gateway remain **disabled** during free launch (`0012` schema present for quotas/future use only).

## Rollback & Safety Rules

- Never run `supabase db reset` on production.
- For bad deployments, roll back Cloudflare Worker version in **Workers & Pages → `orbit-lostgit-com` → Deployments**, and apply a forward additive fix migration rather than deleting production tables or disabling RLS.
