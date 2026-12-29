# Orbit Phase 08 — Baseline Audit

**Date:** 2026-12-29  
**Baseline version:** `0.6.0` (Phases 01–07 implemented)  
**Target:** Phase 08 — Supabase Database Architecture, Authentication, Authorization & Cloud Backend Foundation

## 1. Host Environment & Local Backend Tooling

| Tool                       | Status                | Notes                                                                      |
| -------------------------- | --------------------- | -------------------------------------------------------------------------- |
| Node.js                    | Available (`v26.7.0`) | Supported LTS/current runtime                                              |
| pnpm                       | Available (`12.31.0`) | Single root `pnpm-lock.yaml`                                               |
| Next.js (`apps/web`)       | Available (`16.5.3`)  | Uses `src/proxy.ts` (`proxy` export) instead of deprecated `middleware.ts` |
| Supabase CLI (`supabase`)  | **MISSING**           | Local Supabase stack cannot be started on this host                        |
| Docker (`docker`)          | **MISSING**           | Local PostgreSQL / Auth / Storage containers unavailable                   |
| PostgreSQL client (`psql`) | **MISSING**           | Live SQL execution unavailable on this host                                |
| Rust MSVC `link.exe`       | **MISSING**           | Carried forward from Phases 05–06 (blocks native Rust/Tauri binaries)      |

## 2. Existing Cloud & Auth Surface

| Path                                           | Current State                                                                                             | Finding                                                                                                                                                                                                          |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `.env.example`                                 | Placeholder comments using legacy `NEXT_PUBLIC_SUPABASE_ANON_KEY` / `SUPABASE_SERVICE_ROLE_KEY`           | **Medium**: Update to modern `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` and server-only `SUPABASE_SECRET_KEY` (with clear server-only warning) while documenting legacy compatibility notes                          |
| `supabase/migrations/0001_phase1_boundary.sql` | 4-line boundary marker comment                                                                            | **Info**: Preserve untouched and add ordered Phase 08 migrations (`0002_*` .. `0006_*`)                                                                                                                          |
| `apps/web/src/app/(auth)/`                     | Static `login`, `signup`, `forgot-password` pages labeled "Phase 8 Planned"                               | **High**: Extend with `reset-password`, `verify-email`, `auth/callback`, `auth/confirm`, `auth/error`, `auth/mfa`, `auth/device`, and real Supabase Auth wiring that degrades honestly to `CLOUD_NOT_CONFIGURED` |
| `apps/web/src/app/(dashboard)/app/`            | Dashboard shell + `overview`, `projects`, `workspaces`, `storage`, `dependencies`, `activity`, `settings` | **High**: Keep `/app/storage` browser-local report viewer intact; add `profile`, `organizations`, `teams`, `notifications`, and structured `settings/*` routes                                                   |
| `apps/web/src/app/api/v1/`                     | Public `health`, `version`, `releases`                                                                    | **Info**: Preserve public endpoints and add authenticated `/api/v1/*` routes using unified envelopes and Zod validation                                                                                          |
| `packages/core/src/index.ts`                   | `createLocalOnlyCloudBoundary()`                                                                          | **Info**: Preserve offline local-only default across CLI and Desktop                                                                                                                                             |
| `apps/cli/src/index.ts`                        | 24 local commands; zero auth commands                                                                     | **Medium**: Add optional local-first `orbit auth status                                                                                                                                                          | login | logout`, `orbit whoami`, `orbit sync status` without requiring accounts or storing plaintext credentials |

## 3. Severity Summary

- **Critical (environment blocker, not code defect)**: Local `supabase` CLI, `docker`, and `psql` are absent. Live PostgreSQL migration application, `supabase gen types`, real user-scoped RLS verification against Postgres, and live OAuth/email flows **cannot be executed on this machine** and must be reported honestly as **BLOCKED**.
- **High**: Missing `@orbit/auth` / `@orbit/database` contracts, missing PostgreSQL schema/RLS/storage/template definitions, missing separated Supabase SSR/admin clients, missing authenticated `/api/v1/*` handlers, and missing optional device/PAT flows.
- **Medium**: Legacy env var names in `.env.example`; missing CLI auth boundary commands.
- **Low**: Existing `login`/`signup`/`forgot-password` copy references Phase 1.

## 4. Safety & Verification Scope

- No production or external Supabase project is connected or modified.
- No external emails or OAuth apps are created.
- No secrets are committed or exposed via `NEXT_PUBLIC_*`.
- All verification runs locally via unit tests, static SQL policy checks, TypeScript strict checks, ESLint, Next.js production build, and Playwright E2E tests against the unconfigured (`CLOUD_NOT_CONFIGURED` / `LOCAL_ONLY`) runtime.
