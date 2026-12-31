# Recovery Phase 07 — Authentication Verification

**Date:** 2026-12-31  
**Status:** `BLOCKED` (code-level verification complete; live Supabase Auth flows unverified pending production deployment and test accounts)

## 1. Local Code-Level Verification Matrix

| Flow                              | Implementation                                     | Code Status                                                                                                                        | Live Status                                                                                                 |
| --------------------------------- | -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Public/server env resolution      | `apps/web/src/lib/supabase/env.ts` (`@orbit/auth`) | Verified (`CLOUD_CONFIGURED` vs `LOCAL_ONLY` vs `CLOUD_NOT_CONFIGURED`)                                                            | Deployed Worker currently reports `mode: "local-dev"` and `checks.auth: "not_configured"` (outdated bundle) |
| Session refresh proxy             | `apps/web/src/proxy.ts`                            | Verified (calls `supabase.auth.getUser()`, does not trust raw cookie claims)                                                       | Unverified live                                                                                             |
| OAuth / PKCE callback             | `apps/web/src/app/auth/callback/route.ts`          | Verified (uses `sanitizeRedirectPath`, `exchangeCodeForSession`, redirects safely on error)                                        | Unverified live                                                                                             |
| Email confirmation / recovery OTP | `apps/web/src/app/auth/confirm/route.ts`           | Verified (allowlisted `EmailOtpType`, `sanitizeRedirectPath`, `verifyOtp`)                                                         | Unverified live                                                                                             |
| Profile auto-load & fallback      | `apps/web/src/app/api/v1/me/route.ts`              | Verified (`requireAuthenticatedContext`, DTO mapping, `23505` conflict handling)                                                   | Unverified live                                                                                             |
| Organization creation             | `apps/web/src/app/api/v1/organizations/route.ts`   | Verified (`create_organization_with_owner` RPC under caller RLS client)                                                            | Unverified live                                                                                             |
| Personal Access Tokens            | `apps/web/src/app/api/v1/tokens/route.ts`          | Verified (hashed SHA-256 via `orbit_create_personal_access_token` / `orbit_revoke_personal_access_token`, plaintext returned once) | Unverified live                                                                                             |
| Account export request            | `apps/web/src/app/api/v1/account/export/route.ts`  | Verified (inserts `PENDING` row honestly, notes archive worker is future)                                                          | Unverified live                                                                                             |
| Public registration safety gate   | `apps/web/cloudflare.config.ts`                    | `ORBIT_PUBLIC_REGISTRATION_ENABLED: "false"`                                                                                       | Outdated Worker needs redeploy                                                                              |

## 2. Separation of Responsibilities (Preserved)

- **Supabase GitHub OAuth** signs users into Orbit (`/auth/callback`).
- **Orbit GitHub App (`orbit-by-lostgit`)** authorizes access to approved repositories (`/github/callback`, `/github/setup`).
- **Orbit CLI & Desktop** remain 100% usable locally without authentication (`LOCAL_ONLY` mode preserved for local tools).

## 3. Live Test Scenarios Still Required (After Phase 06 + Production Deploy)

1. Email signup + confirmation link (`/auth/confirm?type=signup`).
2. Invalid/expired confirmation token rejection.
3. Login, session refresh across SSR reload, and logout.
4. Password recovery flow (`/forgot-password` → `/auth/confirm?type=recovery`).
5. GitHub OAuth login via Supabase Auth (`/auth/callback`).
6. Confirm trigger `on_auth_user_created` creates `profiles`, `user_preferences`, `notification_preferences`, `sync_preferences` (audit query #11 returns `0` missing).
7. Account suspension prevents protected actions; profile update cannot modify protected columns.
8. Confirm `auth.users` → no unrequested PII leaks in API responses.
