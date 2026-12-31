# Recovery Phase 07 — GitHub App Integration Report

**Date:** 2026-12-31  
**GitHub App:** `orbit-by-lostgit`  
**Status:** `BLOCKED` (code hardening complete; live credentials, encrypted token persistence RPC, and ownership-binding flow pending)

## 1. Route-by-Route Inventory

| Route                                                                                               | Auth / Gate           | Before Phase 07                                    | After Phase 07                                                            | Live Status                                                                  |
| --------------------------------------------------------------------------------------------------- | --------------------- | -------------------------------------------------- | ------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `GET /api/v1/github/status`                                                                         | Public redacted       | Real config status                                 | Unchanged                                                                 | `PARTIALLY_CONFIGURED` (`GITHUB_APP_PRIVATE_KEY` missing on deployed Worker) |
| `POST /api/v1/github/connect`                                                                       | Auth + configured     | `orbit_github_create_state` with `as never` cast   | Typed RPC call (no cast)                                                  | Pending deploy + live creds                                                  |
| `GET /github/callback`                                                                              | Auth + cookie + state | `as never` RPC casts; discards token (safe)        | Typed RPC calls (no cast)                                                 | Pending encrypted vault wiring                                               |
| `GET /github/setup`                                                                                 | Auth + cookie + state | Never trusts `?installation_id=`; `as never` casts | Typed RPC calls; still fails closed to `verification_required`            | Pending `GET /user/installations` + encrypted token vault                    |
| `GET /api/v1/github/installations`                                                                  | Auth + configured     | RLS query (`github_installations`)                 | Unchanged (bigint serialized as string)                                   | Pending deploy + live creds                                                  |
| `GET /api/v1/github/installations/[id]`                                                             | Auth + configured     | Static error stub                                  | **UUID-validated RLS query (`503` on DB error)**                          | Pending deploy + live creds                                                  |
| `GET /api/v1/github/repositories`                                                                   | Auth + configured     | RLS query (`github_repositories`)                  | Unchanged                                                                 | Pending deploy + live creds                                                  |
| `GET /api/v1/github/repositories/[id]`                                                              | Auth + configured     | Static error stub                                  | **UUID-validated RLS query (`503` on DB error)**                          | Pending deploy + live creds                                                  |
| `GET /api/v1/github/repositories/[id]/branches`                                                     | Auth + configured     | Static error stub                                  | **UUID-validated RLS parent + branch query (`503` on DB error)**          | Pending deploy + live creds                                                  |
| `GET /api/v1/github/repositories/[id]/analysis`                                                     | Auth + configured     | Static error stub                                  | **UUID-validated RLS parent + latest analysis query (`503` on DB error)** | Pending deploy + live creds                                                  |
| `GET /api/v1/github/activity`                                                                       | Auth + configured     | **Fake `200 OK { events: [] }`**                   | **Real RLS query (`github_integration_events`, `503` on DB error)**       | Pending deploy + live creds                                                  |
| `GET /api/v1/github/imports`                                                                        | Auth + configured     | **Fake `200 OK { imports: [] }`**                  | **Real RLS query (`github_repository_imports`, `503` on DB error)**       | Pending deploy + live creds                                                  |
| `POST /api/v1/github/disconnect`                                                                    | Auth + configured     | DB update + cache invalidation                     | Unchanged (note: `recordAuditEvent` ignores insert errors)                | Pending deploy + live creds                                                  |
| `GET /api/v1/github/jobs/[id]`                                                                      | Auth + configured     | Static `REPOSITORY_UNAVAILABLE` stub               | Documented gap (table is in `orbit_private`)                              | Pending worker/RPC                                                           |
| `POST /api/v1/github/import`, `import/preview`                                                      | Auth + configured     | Static `REPOSITORY_ACCESS_DENIED` stub             | Documented gap (requires live installation token + repo tree read)        | Pending live vault + worker                                                  |
| `GET /api/v1/github/repositories/[id]/{commits,contents,tree}`, `POST .../analyze`, `POST .../sync` | Auth + configured     | Static `REPOSITORY_ACCESS_DENIED` stub             | Documented gap (sensitive-file filter active on `contents`)               | Pending live vault + worker                                                  |

## 2. Encrypted Credential Vault Helper (Added in Phase 07)

- Added [`packages/github/src/token-vault.ts`](file:///c:/Users/HP%20OC/Desktop/orbit.lostgit.com/packages/github/src/token-vault.ts) exported via `@orbit/github/server`:
  - Envelope format: `v1:<keyId>:<ivB64Url>:<authTagB64Url>:<cipherB64Url>`
  - Cipher: AES-256-GCM (96-bit random IV, 128-bit auth tag)
  - AAD binding: `v1|<userId>|<connectionId>|<credentialKind>` (blocks cross-user, cross-connection, and cross-kind replay)
  - Env vars: `ORBIT_TOKEN_ENCRYPTION_KEY` (32-byte hex or base64), optional `ORBIT_TOKEN_ENCRYPTION_KEY_ID`, optional `ORBIT_TOKEN_ENCRYPTION_PREVIOUS_KEYS` (rotation key ring)
  - Fails closed (`NOT_CONFIGURED` / `MISCONFIGURED`) — **never** falls back to plaintext or ephemeral generated keys.
- **Not yet wired to `/github/callback` or `/github/setup`** because `ORBIT_TOKEN_ENCRYPTION_KEY` is not provisioned and the `service_role`-only `orbit_private.github_credential_references` RPC does not exist yet.

## 3. Why `verification_required` Remains Safe & Intentional

`/github/setup` intentionally does **not** bind `?installation_id=` from a browser redirect alone. Until the encrypted user-token vault is provisioned and `/github/setup` verifies ownership via `GET /user/installations` (`verifyUserOwnsInstallation`), returning `verification_required` prevents cross-account installation hijacking.

## 4. Production Blocker Observed

Live `GET https://orbit.lostgit.com/api/v1/github/status` reported `state: "PARTIALLY_CONFIGURED"` with `missing: ["GITHUB_APP_PRIVATE_KEY"]`. Owner must verify the secret name and valid PKCS#1/PKCS#8 PEM value in Cloudflare Dashboard secrets for Worker `orbit-lostgit-com`.
