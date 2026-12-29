# Orbit Phase 09 — Owner GitHub App Setup Guide

Follow these steps when ready to register a dedicated Orbit GitHub App (do not reuse unrelated credentials):

1. Open GitHub Developer Settings -> GitHub Apps -> **New GitHub App**.
2. Set:
   - **Homepage URL:** `https://orbit.lostgit.com`
   - **Callback URL:** `https://orbit.lostgit.com/github/callback` (and `http://localhost:3000/github/callback` for local dev)
   - **Setup URL:** `https://orbit.lostgit.com/github/setup`
   - **Webhook URL:** `https://orbit.lostgit.com/api/v1/webhooks/github`
   - **Webhook secret:** Generate a strong random secret (never commit to Git).
3. Grant **Read-only** repository permissions only:
   - **Metadata:** Read-only
   - **Contents:** Read-only
4. Subscribe only to required webhook events:
   - `installation`, `installation_repositories`, `repository`, `push`, `github_app_authorization`
5. Generate a private key (`.pem`) and store all values exclusively in server-side environment secrets:
   - `GITHUB_APP_ID`, `GITHUB_APP_SLUG`, `GITHUB_APP_CLIENT_ID`, `GITHUB_APP_CLIENT_SECRET`, `GITHUB_APP_PRIVATE_KEY`, `GITHUB_APP_WEBHOOK_SECRET`, `GITHUB_API_VERSION=2022-11-28`.
6. Apply `supabase/migrations/0007_github_integration.sql` against local Supabase first, install the App on a dedicated test repository (selected repositories only), and verify callback + webhook signatures end-to-end.
