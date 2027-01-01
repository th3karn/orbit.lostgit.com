# Fix 05 — Safe Production Verification Procedure (`orbit-test-project`)

Execute manually after applying migrations `0016` and `0017`, configuring `ORBIT_TOKEN_ENCRYPTION_KEY`, and deploying the updated Worker. **Never include secret values in evidence.**

1. **Existing Supabase GitHub login:** Sign in via GitHub on `https://orbit.lostgit.com/login` → lands on `/app` showing `Cloud Connected`.
2. **Authenticated profile loads:** Visit `/app/profile` → displays real profile and UTC timestamps.
3. **GitHub App account connection:** Open `/app/github/connect` → start **Connect Account** → authorize `orbit-by-lostgit` → returns with `status=connected`.
4. **Encrypted credentials persist:** Confirm via SQL Editor (read-only count, no ciphertext printed):
   `select count(*) from orbit_private.github_encrypted_credentials where status = 'ACTIVE';` → `>= 1`.
5. **Installation ownership verified:** Install `orbit-by-lostgit` on `orbit-test-project` only → `/github/setup` redirects to `/app/github/installations?status=verified` (not `verification_required`).
6. **Only authorized repositories discovered:** Check `/app/github/repositories` → `orbit-test-project` appears; unselected private repositories do **not** appear.
7. **Repository import succeeds:** Import `orbit-test-project` via `POST /api/v1/github/import` with explicit `approved: true` → persists `ACTIVE` row in `github_repository_imports`.
8. **Static dependency analysis:** Trigger `POST /api/v1/github/repositories/[id]/analyze` → returns detected framework/package manager/dependencies with zero code execution.
9. **Push event webhook:** Push a harmless README commit to `orbit-test-project` → GitHub webhook deliveries show `202` from `POST /api/v1/webhooks/github`.
10. **Durable persistence:** Confirm read-only count incremented in `orbit_private.github_webhook_deliveries`.
11. **Exactly one active job queued:** Confirm `1` active `BRANCH_REFRESH` job in `orbit_private.github_sync_jobs`.
12. **Worker processes job:** Confirm scheduled consumer claims and transitions job to `COMPLETED` and updates `orbit_private.github_worker_heartbeats`.
13. **Analysis reflects new commit:** Re-run analysis and confirm updated manifest/commit metadata.
14. **Duplicate delivery idempotency:** Redeliver same webhook delivery ID in GitHub App settings → returns `200` with `duplicate: true` and does not create a second job.
15. **Removing repository access:** Remove `orbit-test-project` from installation → webhook fires `installation_repositories` and revokes visibility.
16. **Disconnect revokes access:** Click Disconnect (`POST /api/v1/github/disconnect`) → connection becomes `DISCONNECTED`, bindings `REVOKED`, encrypted credentials `REVOKED`.
17. **Sign-out invalidation:** Click Sign out → `/api/v1/me` returns `UNAUTHENTICATED`.
18. **Untrusted execution disabled:** `/api/v1/health/ready` shows `"untrustedExecution": "disabled"`.
19. **Public registration disabled:** `/api/v1/health/ready` shows `"publicRegistration": "disabled"`.
20. **Unrelated routes healthy:** `/`, `/doc`, `/app/storage` remain accessible and console-error-free.
