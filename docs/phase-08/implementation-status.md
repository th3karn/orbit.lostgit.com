# Orbit Phase 08 — Implementation Status

**Date:** 2026-12-29  
**Version:** `0.6.0` (Phase 08 cloud backend foundation)

## Summary

Phase 08 establishes the Orbit Cloud backend foundation using Supabase Auth, PostgreSQL migrations, RLS policies, private Storage buckets, email templates, `@orbit/auth`, `@orbit/database`, Next.js 16 `src/proxy.ts`, authenticated `/api/v1/*` routes, auth/settings UIs, and local-first CLI auth boundary commands—without sacrificing offline CLI/Desktop usability.

## Verified vs Blocked Matrix

| Area                                                                                                | Status                                     | Notes                                                                                                                                |
| --------------------------------------------------------------------------------------------------- | ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| `@orbit/auth` (RBAC, Zod, env states, PAT evaluation, sync conflict merge)                          | **Verified**                               | Covered by unit tests (`pnpm test:auth`)                                                                                             |
| `@orbit/database` (typed schema & DTO mappers)                                                      | **Foundation (Manual Types)**              | Manually authored against `0002..0006`; run `pnpm db:types` once local Supabase starts                                               |
| `supabase/migrations/0001..0006` & `supabase/config.toml`                                           | **Static Verified / Runtime Blocked**      | Static policy & `SECURITY DEFINER search_path` checks pass; live Postgres execution requires Docker + Supabase CLI (missing on host) |
| `supabase/templates/*.html`                                                                         | **Authored (Email Delivery Unconfigured)** | SMTP not configured; zero external emails sent                                                                                       |
| `apps/web` Supabase clients (`client`, `server`, `admin`) & `src/proxy.ts`                          | **Build Verified**                         | Graceful `CLOUD_NOT_CONFIGURED` fallback; Next.js 16 `proxy.ts` convention                                                           |
| Authenticated `/api/v1/*` endpoints (15 route files)                                                | **Build Verified**                         | Unified envelopes, Zod validation, `getUser()` auth, `503` when unconfigured                                                         |
| Auth pages (`/login`, `/signup`, `/forgot-password`, `/reset-password`, `/verify-email`, `/auth/*`) | **E2E Verified (Unconfigured State)**      | Zero fake logins; OAuth providers disabled until configured                                                                          |
| Live PostgreSQL RLS / OAuth / Email / Storage Upload E2E                                            | **BLOCKED**                                | Host lacks `supabase` CLI, `docker`, `psql`, and external OAuth credentials                                                          |
| CLI `orbit auth status                                                                              | login                                      | logout`, `orbit whoami`, `orbit sync status`                                                                                         | **Verified** | Honest local-only boundary; zero plaintext credential storage |

## Next Steps When Local Supabase Is Available

1. Install Docker Desktop and Supabase CLI.
2. Run `supabase start` and `supabase db reset`.
3. Run `pnpm db:types` to replace manual types with generated schema types.
4. Execute real user-scoped RLS verification across two isolated local test accounts.
5. Configure GitHub/Google OAuth credentials and SMTP exclusively in local/staging secrets.
