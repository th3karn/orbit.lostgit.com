# Orbit Phase 12 — Status & Baseline Audit

**Date:** 2026-12-29  
**Specification:** [docs/Orbit-Phase-12-Antigravity.md](../Orbit-Phase-12-Antigravity.md)  
**Baseline version:** `0.6.0` (Phases 01–11 implemented)

## 1. Host & External Prerequisites

| Prerequisite                         | Status           | Notes                                                                          |
| ------------------------------------ | ---------------- | ------------------------------------------------------------------------------ |
| Node.js / pnpm                       | `AVAILABLE`      | `v26.7.0` / `pnpm 12.31.0`                                                     |
| Local private object storage         | `AVAILABLE`      | Isolated `os.tmpdir()` directories for tests & benchmarks                      |
| Cloudflare R2 / S3 credentials       | `NOT_CONFIGURED` | No `R2_*` credentials; contract tests run locally, live R2 **PENDING**         |
| Docker / gVisor / microVM            | `BLOCKED`        | Absent on Windows 11 workstation (remote untrusted build isolation disabled)   |
| Local Supabase (`supabase` / `psql`) | `BLOCKED`        | Absent on workstation (live migration `0010` apply & Postgres RLS **BLOCKED**) |
| GitHub App (`GITHUB_APP_*`)          | `NOT_CONFIGURED` | Carried forward from Phase 09                                                  |

## 2. First Failing Acceptance Case (TDD Baseline)

Before implementing `@orbit/build-contracts`, `@orbit/artifact-storage`, and `services/build-worker`, no distributed build cache, canonical cache key engine, two-worker output restoration path, or immutable build artifact storage existed in the repository.

## 3. Target Architecture (Phase 12)

- **Packages:** `@orbit/build-contracts` (versioned `BuildSpec`, transition table, canonical SHA-256 cache keys, invalidation explainer, monorepo DAG scheduler, framework adapters, cross-chunk secret redactor) and `@orbit/artifact-storage` (`ArtifactStorageProvider`, `LocalPrivateObjectStorageProvider`, fail-closed `CloudflareR2StorageProvider`).
- **Worker Service:** `services/build-worker` (`BuildWorkerEngine` executing local deterministic builds in isolated disposable roots, L1/L2/L3 cache layers, single-writer lease/generation fencing, cancellation vs completion winner, failure recovery, and preflight CLI).
- **Database Migration:** `supabase/migrations/0010_remote_builds_and_caching.sql` (additive tables + strict RLS + private `build_cache_leases` / `build_log_references`).
- **Web APIs & UI:** `/api/v1/workspaces/[id]/builds/**`, `/api/v1/workspaces/[id]/cache`, `/app/workspaces/[id]/builds`, `/[buildId]`, `/settings`, `/app/workspaces/[id]/cache`, Studio build action, and public `/doc/cloud/builds`, `/doc/cloud/caching`, `/doc/cli/build`.
- **CLI:** `orbit build plan|run|list|show|logs|cancel|retry|artifacts`, `orbit cache stats`.

## 4. Verification Tracking

| Check                                                                               | Status           | Notes                                                                   |
| ----------------------------------------------------------------------------------- | ---------------- | ----------------------------------------------------------------------- |
| `pnpm check:builds`                                                                 | `PASS`           | `8/8` tests (`build-contracts`, `artifact-storage`, `two-worker-cache`) |
| ESLint (`@orbit/build-contracts`, `@orbit/artifact-storage`, `@orbit/build-worker`) | `PASS`           | Zero errors or warnings                                                 |
| `pnpm build:cli` & `pnpm builds:doctor`                                             | `PASS`           | CLI compiled and preflight executed                                     |
| `pnpm lint:web`                                                                     | `PASS`           | Zero ESLint errors                                                      |
| `pnpm typecheck:web`                                                                | `PASS`           | `tsc --noEmit` clean                                                    |
| `pnpm build:web`                                                                    | `PASS`           | Next.js 16.5.3 Turbopack production build (`154/154` static pages)      |
| `pnpm desktop:check`                                                                | `PASS`           | ESLint + `tsc --noEmit` + Vite build (`2.40s`)                          |
| `pnpm test:web:e2e`                                                                 | `PASS`           | Playwright `10/10` passed (`37.4s`), including 7 responsive viewports   |
| Live Cloudflare R2 / S3 storage                                                     | `NOT_CONFIGURED` | No `R2_*` credentials; `CloudflareR2StorageProvider` fails closed       |
| Live Supabase migration `0010` & Postgres RLS                                       | `BLOCKED`        | `supabase` CLI and `psql` absent on workstation                         |
| Isolated remote container builds (Docker / gVisor / microVM)                        | `BLOCKED`        | Absent on Windows 11 workstation                                        |
| Rust / Tauri native build                                                           | `BLOCKED`        | MSVC `link.exe` absent on workstation                                   |

- **Measured Local Two-Worker Benchmark (`pnpm benchmark:builds`, `win32-x64`, `node v26.7.0`, `27,019 B` artifact):**
  - Cold build (`MISS`): `67.78 ms`
  - Clean Worker B cache restores (`HIT`, 5 runs): `26 ms`, `7.49 ms`, `5.38 ms`, `11.58 ms`, `20.46 ms` (median: `11.58 ms`).
  - _Scope note:_ Local isolated `os.tmpdir()` deterministic fixture only; does not represent networked Cloudflare R2 or remote container latency.
