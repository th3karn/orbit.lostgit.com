# Orbit Phase 09 — Baseline Audit

**Date:** 2026-12-29  
**Baseline version:** `0.6.0` (Phases 01–08 implemented)  
**Target:** Phase 09 — GitHub App Integration, Repository Management, Synchronization & Cloud Import Engine

## 1. Host Environment & External Integration Availability

| Prerequisite                       | Status                                 | Notes                                                                            |
| ---------------------------------- | -------------------------------------- | -------------------------------------------------------------------------------- |
| Node.js / pnpm                     | Available (`v26.7.0` / `pnpm 12.31.0`) | Single root `pnpm-lock.yaml`                                                     |
| `GITHUB_APP_*` credentials         | **ABSENT**                             | Zero GitHub App ID, Client ID/Secret, Private Key, or Webhook Secret present     |
| `SUPABASE_*` credentials           | **ABSENT**                             | Carried forward from Phase 08; cloud backend runs in `CLOUD_NOT_CONFIGURED`      |
| `supabase` CLI / `docker` / `psql` | **MISSING**                            | Live PostgreSQL migration apply & RLS execution remain **BLOCKED**               |
| MSVC `link.exe` / `rustc 1.97`     | **MISSING**                            | Carried forward from Phases 05–06; native Rust/Tauri binaries remain **BLOCKED** |

## 2. Existing Phase 08 Foundation Audit

| Surface                              | Status                        | Phase 09 Reuse                                                                                                      |
| ------------------------------------ | ----------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `@orbit/auth`                        | Verified (`10/10` unit tests) | Reuse RBAC (`OWNER`/`ADMIN`/`MEMBER`/`VIEWER`), `authorize()`, `sanitizeRedirectPath()`, `OrbitAuthError` envelopes |
| `@orbit/database`                    | Foundation (manual types)     | Extend with Phase 09 tables (`0007_github_integration.sql`) and DTO mappers                                         |
| `apps/web/src/server/api-context.ts` | Verified                      | Reuse `requireAuthenticatedContext()`, `parseJsonBody()`, `recordAuditEvent()`, `jsonOk()`, `jsonError()`           |
| `apps/web/src/proxy.ts`              | Verified (Next.js 16)         | Session cookie refresh already wired; no deprecated `middleware.ts`                                                 |
| `supabase/migrations/0001..0006`     | Static verified               | Add `0007_github_integration.sql` preserving all Phase 08 tables and RLS                                            |
| `apps/cli`                           | Verified (`4/4` tests)        | Extend with `orbit github *` subcommands; keep all local commands offline                                           |
| `apps/desktop`                       | Frontend verified             | Add honest GitHub integration view without embedded app keys/tokens                                                 |
| `services/`                          | README only                   | Add `services/github-sync` durable PostgreSQL-backed worker                                                         |

## 3. Severity Summary

- **Critical (external configuration blocker, not code defect)**: No GitHub App registration/credentials, no Supabase credentials, and no Docker/Supabase CLI exist on this workstation. Live GitHub OAuth/installation verification, live webhook delivery from GitHub, and live PostgreSQL RLS execution **cannot run here** and are reported honestly as **BLOCKED**.
- **High**: Need strict separation between Supabase GitHub OAuth login and GitHub App repository authorization; independent installation verification (never trusting `?installation_id=` query parameters alone); raw-body `X-Hub-Signature-256` verification; durable background sync job queue; read-only metadata-only repository import; static non-executing framework/dependency/monorepo analyzer.
- **Medium**: Add `services/*` to `pnpm-workspace.yaml` and `GITHUB_*` placeholders to `.env.example`.

## 4. Safety Guarantees

- Zero real GitHub Apps created, zero real repositories read or modified, zero external webhooks registered.
- Zero imported repository code executed anywhere.
- Zero raw GitHub App private keys, client secrets, webhook secrets, or user/installation tokens exposed in `NEXT_PUBLIC_*`, logs, URLs, or browser storage.
