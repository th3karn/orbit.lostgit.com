# Orbit Phase 13 — Status & Baseline Audit

**Date:** 2026-12-29  
**Specification:** [docs/Orbit-Phase-13-Antigravity.md](../Orbit-Phase-13-Antigravity.md) (also provided at `C:\Users\HP OC\Downloads\Orbit-Phase-13-Antigravity.md`)  
**Baseline version:** `0.1.0` root monorepo / Phases 01–12 implemented  
**Host platform:** Microsoft Windows NT 10.0.26300.0 (Windows 11 x64), `7.65 GiB` RAM, `4` logical CPUs

## 1. Host & External Prerequisites

| Tool / Prerequisite                    | Status           | Notes                                                                                                |
| -------------------------------------- | ---------------- | ---------------------------------------------------------------------------------------------------- |
| `node`                                 | `FOUND`          | `C:\Program Files\nodejs\node.exe` (`v26.7.0`)                                                       |
| `pnpm`                                 | `FOUND`          | `C:\Users\HP OC\AppData\Roaming\npm\pnpm.ps1` (`12.31.0`)                                            |
| `git`                                  | `FOUND`          | `C:\Program Files\Git\cmd\git.exe` (note: current workspace folder is not initialized as a git repo) |
| `tar`                                  | `FOUND`          | `C:\WINDOWS\system32\tar.exe`                                                                        |
| `rustc` / `cargo`                      | `FOUND`          | Present; MSVC `link.exe` **MISSING** (blocks native Rust/Tauri link)                                 |
| `docker` / `podman`                    | `MISSING`        | Blocks live Compose `up`, container build, healthcheck & Linux isolation verification                |
| `supabase` CLI                         | `MISSING`        | Blocks live local Supabase stack startup & type generation                                           |
| `psql` / `pg_dump` / `pg_restore`      | `MISSING`        | Blocks live PostgreSQL migration apply & dump/restore drill                                          |
| `openssl` / `age`                      | `MISSING`        | Local encrypted backups use Node `node:crypto` AES-256-GCM authenticated envelopes instead           |
| `caddy` / `nginx` / `traefik`          | `MISSING`        | Reverse proxy configs authored & unit-validated; live TLS/proxy test **BLOCKED**                     |
| `R2_*` / `GITHUB_APP_*` / `SUPABASE_*` | `NOT_CONFIGURED` | No hosted credentials configured; local-only mode preserved                                          |

## 2. End-to-End Trace (Studio Save → Phase 12 Build → Artifact Publication → Shutdown)

| Stage                | Existing Implementation                                                                                      | Required Service / Port / Storage                                                                          | Gap Identified for Phase 13                                                                                         |
| -------------------- | ------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Auth & Authorization | `apps/web/src/server/api-context.ts`, `@orbit/auth`, Supabase SSR                                            | `orbit-web` (`3000`), Supabase Auth/API (`54321`), PostgreSQL (`54322`)                                    | No instance-operator role separate from org owner; no single-use expiring operator enrollment flow                  |
| Studio Save          | `services/workspace-agent`, `/api/v1/workspaces/[id]/files`                                                  | `orbit-workspace-agent` (private), persistent workspace volume                                             | No containerized deployment, Dockerfile, or backup inventory linkage                                                |
| Build Job Lease      | `supabase/migrations/0010_remote_builds_and_caching.sql`, `orbit_private.claim_build_requests()`             | PostgreSQL (`54322`), `orbit_private.build_cache_leases`                                                   | Worker drain/shutdown renewal & crash-between-upload-and-commit orphan cleanup need explicit Phase 13 helper & test |
| Worker Execution     | `services/build-worker` (`SharedBuildCoordinator`, `executeWorkerBuild`)                                     | `orbit-build-worker` (private), isolated runtime provider                                                  | Docker/gVisor absent on host; untrusted builds must remain disabled when sandbox missing                            |
| Object Storage       | `packages/artifact-storage` (`LocalPrivateObjectStorageProvider`, fail-closed `CloudflareR2StorageProvider`) | Private local object volume (`/var/lib/orbit/objects`) or external S3/R2                                   | No encrypted backup/manifest/restore pipeline or data-class storage accounting                                      |
| Shutdown & Recovery  | None in repo prior to Phase 13                                                                               | `scripts/self-host/`, `infra/self-host/`, `@orbit/self-host`                                               | Need idempotent `selfhost:*` CLI, Compose stacks, reverse proxy, encrypted backup/restore, upgrade/rollback         |
| Admin Observability  | `/api/v1/health` (liveness only)                                                                             | `/api/v1/health/live`, `/api/v1/health/ready`, `/api/v1/admin/infrastructure`, `/app/admin/infrastructure` | Need minimal liveness/readiness probes & protected operator dashboard                                               |

## 3. Existing Docker & Infrastructure Files

- `infrastructure/development/docker-compose.yml` — Phase 10 single-container local dev fixture (`orbit-workspace-fixture`, `node:22-bookworm-slim`, `network_mode: none`, non-root, read-only rootfs). Preserved untouched.
- `supabase/config.toml` — Local Supabase CLI configuration (`project_id = "orbit-local"`, ports `54321–54324`, PostgreSQL `15`). Preserved untouched.
- `supabase/migrations/0001..0010` — Existing migrations through Phase 12. Phase 13 adds additive `0011_self_host_and_operations.sql`.

## 4. Phase 13 Gate Verification Matrix

| Gate                             | Status    | Evidence / Scope                                                                                                                                                                                                               |
| -------------------------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Fresh install                    | `PASS`    | Local `os.tmpdir()` test (path containing spaces): `init` creates config & backup key outside VCS; repeat `init` preserves keys & sentinel data; `doctor` reports blockers without leaking secrets                             |
| Enrollment                       | `PASS`    | Concurrent `Promise.all` claims allow exactly 1 winner; replay returns `ALREADY_CLAIMED`; expired token returns `EXPIRED`                                                                                                      |
| Persistence                      | `PASS`    | Studio file + built artifact persist across storage re-open; disposable CLI drill verified `init → doctor → status → backup → restore --dry-run → upgrade --dry-run → down`                                                    |
| Isolation                        | `PARTIAL` | Local object store cross-tenant read returns `null`; `/api/v1/admin/infrastructure` checks `public.am_i_instance_operator()` (`503` unconfigured, `403` non-operator); live Postgres RLS **BLOCKED** (no Docker/Supabase/psql) |
| Reuse                            | `PASS`    | Clean Worker B reuses Worker A output (`HIT`, compiler skipped, identical manifest SHA-256); lockfile change invalidates `"lockfile"`; dry-run cache eviction preserves retained artifacts                                     |
| Failure handling                 | `PASS`    | Loopback port conflict, missing backup key, simulated low disk + backpressure, worker crash orphan staging sweep, injected pre-commit backup failure preserving `latest.json`                                                  |
| Recovery                         | `PASS`    | AES-256-GCM encrypted backup + SHA-256 manifest restored into second empty dir with byte-identical artifact digest & safe validation mode; non-empty, corrupt, and wrong-key restores rejected                                 |
| Upgrade                          | `PASS`    | Locked upgrade `0010 → 0011` creates verified backup; injected migration failure preserves failed diagnostics and rolls back to prior schema                                                                                   |
| Platforms                        | `PARTIAL` | Windows 11 x64 (`node v26.7.0`, `pnpm 12.31.0`) verified for local engine/CLI/web/desktop-frontend; live Linux VPS & Docker Desktop **BLOCKED** (absent on host)                                                               |
| Regression                       | `PASS`    | `pnpm check:selfhost` (`5/5` tests), `pnpm lint:web`, `pnpm typecheck:web`, `pnpm build:web` (`165/165` static pages), `pnpm desktop:check`, `pnpm test:web:e2e` (`11/11`, `44.2s`)                                            |
| Live containers / Postgres / TLS | `BLOCKED` | `docker`, `podman`, `supabase`, `psql`, `pg_dump`, `pg_restore`, `caddy`, `age`, `openssl` absent on workstation                                                                                                               |
| Rust / Tauri native build        | `BLOCKED` | MSVC `link.exe` absent on workstation                                                                                                                                                                                          |

## 5. Phase 14 Handoff Notes

- Self-hosting and local CLI/Desktop remain completely free with no billing account required.
- Existing metering hooks available for Phase 14 hosted billing: `public.storage_class_snapshots` (data-class byte accounting), Phase 10 `/api/v1/workspaces/[id]/usage`, and Phase 12 `build_attempts` / `build_artifacts` size & duration records.
- Do **not** couple local CLI, `scripts/self-host/cli.mjs`, or self-hosted deployments to hosted payment webhooks or subscription checks.
