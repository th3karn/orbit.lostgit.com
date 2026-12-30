# Orbit Implementation Status (Phase 01–15)

Tracks engineering milestones using status labels: `Pending`, `In progress`, `Implemented`, `Verified`, `Partially verified`, `Blocked`.

## Phase 15 Release Candidate Summary (`HOLD`)

See full matrix, workflows, benchmarks, recovery & release decision in [docs/phase-15/status.md](phase-15/status.md) and [docs/phase-15/release.md](phase-15/release.md).

| Area                                                             | Status         | Notes                                                                                                                       |
| ---------------------------------------------------------------- | -------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Release Candidate (`cand_fbd0d1fc5276`, proposed `1.0.0-beta.1`) | Blocked / Hold | Overall **`HOLD`** due to missing root `LICENSE`; `Orbit Website` is **`READY FOR REVIEW`**                                 |
| Storage Benchmark (`pnpm bench:storage`)                         | Verified       | 5 rotated offline reps on NTFS: `0 B` additional P2 bytes vs `829,440 B` distinct copy (`100%` saving on identical fixture) |
| Recovery & Security Audits                                       | Verified       | Interrupted hibernation recovery (`81ms`), `pnpm audit` (`0` vulnerabilities / `777` deps), client bundle secret scan clean |

## Phase 14 Milestone Summary

See detailed status, acceptance matrix, and Phase 15 handoff checklist in [docs/phase-14/status.md](phase-14/status.md).

| Area                                                                                                                                                     | Status             | Notes                                                                                         |
| -------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ | --------------------------------------------------------------------------------------------- |
| `@orbit/billing` (catalog, integer minor-unit metering, atomic reservations, Razorpay Test Mode + CI adapter, subscription coordinator, reconciliation)  | Verified           | `9/9` deterministic acceptance tests covering all 15 spec scenarios                           |
| `supabase/migrations/0012_monetization_billing_and_metering.sql`                                                                                         | Partially verified | Static SQL & RLS authored; live Postgres concurrency/RLS (`pnpm test:billing:db`) **BLOCKED** |
| Web `/pricing`, `/app/settings/billing{,/usage,/invoices}`, `/app/admin/billing`, `/api/v1/billing/*`, `/api/v1/webhooks/razorpay`, `/doc/cloud/billing` | Verified           | Live billing disabled; checkout hidden until validated `providerPlanId` exists                |

## Phase 13 Milestone Summary

See detailed status, gate results, and host blockers in [docs/phase-13/status.md](phase-13/status.md).

| Area                                                                                                                                         | Status             | Notes                                                                                                                       |
| -------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| `@orbit/self-host` (config, secrets, redaction, AES-256-GCM backup/restore, enrollment, storage accounting, locked upgrade/rollback, doctor) | Verified           | `5/5` isolated `os.tmpdir()` acceptance tests pass (including spaces in paths)                                              |
| `infra/self-host/` (Compose stacks, non-root Dockerfiles, Caddyfiles, `.env.selfhost.example`)                                               | Partially verified | Authored & reviewed; live container build/up/TLS **BLOCKED** (no Docker/Caddy on host)                                      |
| `scripts/self-host/cli.mjs` (`pnpm selfhost:*`)                                                                                              | Verified           | Disposable end-to-end drill passed (`init`, `doctor`, `status`, `backup`, `restore --dry-run`, `upgrade --dry-run`, `down`) |
| `supabase/migrations/0011_self_host_and_operations.sql`                                                                                      | Partially verified | Static SQL & RLS checks authored; live Postgres apply/RLS **BLOCKED** (no Docker/Supabase/psql)                             |
| Web `/api/v1/health/{live,ready}`, `/api/v1/admin/infrastructure`, `/app/admin/infrastructure`, `/doc/self-host/**`                          | Verified           | Operator check separated from org owner; zero secrets/paths exposed                                                         |

## Post-Phase-15 Stabilization & CI Audit (Free Local-First Launch)

| Area                                                                                                                                    | Status                      | Notes                                                                                                                                                                          |
| --------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Rust cross-platform fixes (`orbit-filesystem` `Win32_Security`, `#[cfg(windows)]` `is_cloud_placeholder`, Unix/Linux `needless_return`) | Verified (fmt) / Pending CI | Windows local `cargo check`/`clippy` blocked by missing MSVC `link.exe`; verify on Linux/macOS/Windows CI runners                                                              |
| `pnpm 12` trusted resolution & shared store discovery                                                                                   | Verified                    | Supports `pnpm.mjs`, rejects relative `PATH` and `/node_modules/.bin`; `trusted-exec.test.ts` + `store-sharing.test.ts` pass                                                   |
| `supabase/migrations/0013_github_private_rpc.sql` & `supabase/verification/0013_github_private_rpc.sql`                                 | Partially verified          | Narrow `service_role`-only RPCs keep `orbit_private` unexposed; live DB verification **BLOCKED** (no Docker/Supabase CLI locally)                                              |
| GitHub OAuth state, webhook atomic enqueue & `callback`/`setup` hardening                                                               | Partially verified          | Single-use state, `p_install` separation, `Content-Length` pre-check, query-safe redirect, fail-closed `503`; live GitHub App & installation ownership sync **NOT CONFIGURED** |
| `/api/v1/tokens` private-schema access                                                                                                  | Partially verified (P2)     | Still calls `.schema("orbit_private").from("personal_access_tokens")`; follow-up RPC migration needed before enabling PAT APIs                                                 |
| Cloudflare Workers (`vinext`)                                                                                                           | Verified                    | `pnpm run cf:build` & local `workerd` preview pass with `ORBIT_LOCAL_ONLY="true"` & `ORBIT_UNTRUSTED_EXECUTION_ENABLED="false"`                                                |

## Phase 12 Milestone Summary

See detailed status and real two-worker cache results in [docs/phase-12/status.md](phase-12/status.md).

| Area                                                                                                                    | Status             | Notes                                                                                                    |
| ----------------------------------------------------------------------------------------------------------------------- | ------------------ | -------------------------------------------------------------------------------------------------------- |
| `@orbit/build-contracts`, `@orbit/artifact-storage`, `services/build-worker`                                            | Verified           | Two-worker cache HIT/skip-compiler, invalidation, tenant isolation, corruption & cancellation tests pass |
| `supabase/migrations/0010_remote_builds_and_caching.sql`                                                                | Partially verified | Static checks pass; live Postgres apply & R2 bucket operations **BLOCKED** (no Docker/Supabase/R2 creds) |
| Web Build APIs/UI (`/app/workspaces/[id]/builds/**`, `/cache`), Studio link, docs & CLI `orbit build *` / `cache stats` | Verified           | Zero fabricated builds or cache hits; local CLI offline-capable                                          |

## Phase 11 Milestone Summary

See detailed breakdown in [docs/phase-11/implementation-status.md](phase-11/implementation-status.md).

| Area                                                                                                           | Status             | Notes                                                                                                  |
| -------------------------------------------------------------------------------------------------------------- | ------------------ | ------------------------------------------------------------------------------------------------------ |
| `@orbit/studio-contracts`, `services/workspace-agent`, `services/realtime-gateway`, `services/preview-gateway` | Verified           | `4/4` tests (incl. isolated `os.tmpdir()` atomic save & conflict checks); zero host shell exposure     |
| `supabase/migrations/0009_orbit_studio.sql`                                                                    | Partially verified | Static checks pass; live Postgres apply & RLS **BLOCKED** (no Docker/Supabase CLI)                     |
| Orbit Studio UI (`/app/workspaces/[id]/studio`, `/settings`, `/history`), APIs & `/doc/studio`                 | Verified           | Orbit Dark tokens, split panes, command palette, honest `TERMINAL_UNAVAILABLE` & `PREVIEW_UNAVAILABLE` |

## Phase 10 Milestone Summary

See detailed breakdown and capability matrix in [docs/phase-10/implementation-status.md](phase-10/implementation-status.md).

| Area                                                                                                              | Status             | Notes                                                                                      |
| ----------------------------------------------------------------------------------------------------------------- | ------------------ | ------------------------------------------------------------------------------------------ |
| `@orbit/cloud-contracts`, `@orbit/runtime-provider`, `services/workspace-orchestrator`                            | Verified           | `8/8` unit/fault tests passed; refuses silent fallback to Docker in `MANAGED_MULTI_TENANT` |
| `infrastructure/development/docker-compose.yml` & `supabase/migrations/0008_cloud_workspace_infrastructure.sql`   | Partially verified | Static checks pass; live Docker / gVisor / microVM / Postgres **BLOCKED** on host          |
| Web APIs (`/api/v1/runtime/*`, `/api/v1/workspaces/[id]/*`), UI (`/app/workspaces/new`, `/app/usage`), docs & CLI | Verified           | Honest `503` / `unavailable` states; zero fake running workspaces or preview URLs          |

## Phase 09 Milestone Summary

See detailed breakdown and host blockers in [docs/phase-09/implementation-status.md](phase-09/implementation-status.md).

| Area                                                                                                                     | Status             | Notes                                                                                                       |
| ------------------------------------------------------------------------------------------------------------------------ | ------------------ | ----------------------------------------------------------------------------------------------------------- |
| `@orbit/github` (contracts, env states, least-privilege model, Octokit server helpers, webhook HMAC-SHA256 verifier)     | Verified           | Unit tests cover config states, state nonces, private access gates, token cache dedup & webhook signatures  |
| `@orbit/repository-analysis` (static framework, monorepo, manifest, runtime detector)                                    | Verified           | Zero execution; bounded parsing; credential redaction                                                       |
| `services/github-sync` (durable worker preflight/retry logic) & `supabase/migrations/0007_github_integration.sql`        | Partially verified | Worker builds & static SQL checks pass; live Postgres/RLS/webhook execution **BLOCKED** (no Docker/secrets) |
| Web `/api/v1/github/*`, `/api/v1/webhooks/github`, `/github/callback`, `/github/setup`, `/app/github/**`, `/doc/github*` | Verified           | Honest `NOT_CONFIGURED` / `503` degradation; zero fake repos or metrics                                     |
| CLI `orbit github *` (11 read-only subcommands) & Desktop GitHub status notice                                           | Verified           | Local commands remain 100% offline-capable                                                                  |

## Phase 08 Milestone Summary

See detailed breakdown and host blockers in [docs/phase-08/implementation-status.md](phase-08/implementation-status.md).

| Area                                                                                                      | Status             | Notes                                                                                                         |
| --------------------------------------------------------------------------------------------------------- | ------------------ | ------------------------------------------------------------------------------------------------------------- |
| `@orbit/auth` (RBAC, Zod, env states, PAT evaluation, preference sync merge)                              | Verified           | Covered by unit tests (`pnpm test:auth`)                                                                      |
| `@orbit/database` (typed `Database` schema & DTO mappers)                                                 | Foundation         | Manually authored against migrations `0002..0006`; regenerate with `pnpm db:types` once local Supabase runs   |
| `supabase/migrations/0001..0006`, `supabase/config.toml`, `supabase/templates/*.html`                     | Partially verified | Static RLS & `SECURITY DEFINER search_path` checks pass; live Postgres/RLS/OAuth **BLOCKED** (no Docker/CLI)  |
| Next.js 16 `src/proxy.ts`, separated Supabase clients, 15 `/api/v1/*` handlers, auth & settings UI routes | Verified           | Clean `CLOUD_NOT_CONFIGURED` degradation (`503` on protected APIs); `/app/storage` remains accessible offline |
| CLI optional auth boundary (`orbit auth status                                                            | login              | logout`, `orbit whoami`, `orbit sync status`)                                                                 | Verified | Zero plaintext credential storage; local CLI commands remain 100% offline-capable |

## Phase 08 Milestone Summary

See detailed breakdown and host blockers in [docs/phase-08/implementation-status.md](phase-08/implementation-status.md).

| Area                                                                                                      | Status             | Notes                                                                                                         |
| --------------------------------------------------------------------------------------------------------- | ------------------ | ------------------------------------------------------------------------------------------------------------- |
| `@orbit/auth` (RBAC, Zod, env states, PAT evaluation, preference sync merge)                              | Verified           | Covered by unit tests (`pnpm test:auth`)                                                                      |
| `@orbit/database` (typed `Database` schema & DTO mappers)                                                 | Foundation         | Manually authored against migrations `0002..0006`; regenerate with `pnpm db:types` once local Supabase runs   |
| `supabase/migrations/0001..0006`, `supabase/config.toml`, `supabase/templates/*.html`                     | Partially verified | Static RLS & `SECURITY DEFINER search_path` checks pass; live Postgres/RLS/OAuth **BLOCKED** (no Docker/CLI)  |
| Next.js 16 `src/proxy.ts`, separated Supabase clients, 15 `/api/v1/*` handlers, auth & settings UI routes | Verified           | Clean `CLOUD_NOT_CONFIGURED` degradation (`503` on protected APIs); `/app/storage` remains accessible offline |
| CLI optional auth boundary (`orbit auth status                                                            | login              | logout`, `orbit whoami`, `orbit sync status`)                                                                 | Verified | Zero plaintext credential storage; local CLI commands remain 100% offline-capable |

## Phase 07 Milestone Summary

See detailed breakdown in [docs/phase-07/implementation-status.md](phase-07/implementation-status.md).

| Area                                                                                                          | Status   | Notes                                                                                                   |
| ------------------------------------------------------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------- |
| Single-domain website routes, simulator, blog, RSS, SEO (`sitemap.xml`, `robots.txt`, `manifest.webmanifest`) | Verified | Built under `apps/web` (`https://orbit.lostgit.com`) with zero fabricated releases/metrics/testimonials |
| Public releases API (`GET /api/v1/releases`) & `/doc/api`                                                     | Verified | Honest `source-only` status until signed desktop installers are published                               |

## Phase 06 Milestone Summary

See detailed breakdown and capability matrix in [docs/phase-06/implementation-status.md](phase-06/implementation-status.md).

| Area                                                                                         | Status             | Notes                                                                                                |
| -------------------------------------------------------------------------------------------- | ------------------ | ---------------------------------------------------------------------------------------------------- |
| Modular Desktop shell, 4-group sidebar, 14 views, Command Palette (`Ctrl+K`), Shortcuts      | Verified           | Strict TS, ESLint, Vite build; zero fake data or Node `fs`/`path` imports                            |
| 6-step Onboarding, 12-group Settings, local redacted diagnostics & crisp geometric app icons | Verified           | `128x128.png` inspected visually; telemetry always disabled                                          |
| Tauri v2 packaging config (`v0.6.0`, `1440×900`, `bundle.active: true`, strict CSP)          | Partially verified | Native binary/installers **BLOCKED** locally (missing MSVC `link.exe` & `cargo-platform@0.3.5` MSRV) |

## Phase 05 Milestone Summary

See detailed breakdown and honest host limitations in [docs/phase-05/implementation-status.md](phase-05/implementation-status.md).

| Area                                                                                                    | Status             | Notes                                                                                                      |
| ------------------------------------------------------------------------------------------------------- | ------------------ | ---------------------------------------------------------------------------------------------------------- |
| Pre-Phase 05 audit & TypeScript baseline (`docs/phase-05/baseline-audit.md`, `performance-baseline.md`) | Verified           | Measured `10`, `100`, `storage`, `duplicates`, `incremental` live on 4-CPU / 7.65 GiB Win11 host           |
| Rust workspace (12 acyclic crates, RAII `OwnedWinHandle`, FIPS 180-4 SHA-256)                           | Partially verified | Authored cleanly; `cargo fmt` checked; `cargo check`/`clippy`/`test` **BLOCKED** (missing MSVC `link.exe`) |
| TypeScript `@orbit/native-engine` contracts, NDJSON IPC & fallback                                      | Verified           | Protocol `1.0.0`, `4 MiB` message cap, trusted binary resolution, `auto`/`native`/`typescript` selection   |
| CLI `v0.5.0` (`orbit engine *` + `--engine` flag) & Desktop `Native Engine` dashboard view              | Partially verified | CLI & Vite frontend wired cleanly; native Tauri binary **BLOCKED** (missing MSVC `link.exe`)               |

## Phase 04 Milestone Summary

See detailed breakdown and bug fixes in [docs/phase-04/implementation-status.md](phase-04/implementation-status.md).

| Area                                                                         | Status             | Notes                                                                               |
| ---------------------------------------------------------------------------- | ------------------ | ----------------------------------------------------------------------------------- |
| Schemas, SQLite v3 & FK-safe repository (`@orbit/types`, `@orbit/indexer`)   | Verified           | `ORBIT_PHASE4_SCHEMA_VERSION = "4.0.0"`, 11 tables, `ON CONFLICT ... DO UPDATE`     |
| Trusted execution, graphs & compatibility (`@orbit/dependencies`)            | Verified           | `3/3` files, `7/7` tests passed; `shell: false`, credential redaction               |
| Volume capabilities, store discovery & sharing (`@orbit/shared-store`)       | Verified           | `1/1` file, `3/3` tests passed; handles `pnpm 12.31.0` `\v11` versioned path        |
| Manager-preserving installer & offline verification (`@orbit/installer`)     | Verified           | `1/1` file, `2/2` tests passed; `CACHE_PRESENT` vs `OFFLINE_INSTALL_VERIFIED`       |
| `npm -> pnpm` staging, execution, rollback & bulk (`@orbit/migration`)       | Verified           | `1/1` file, `2/2` tests passed (7 fault hooks)                                      |
| Real local-registry `npm 11.19.0` + `pnpm 12.31.0` E2E (`tests/integration`) | Verified           | `5/5` integration files (`7/7` tests) passed including rollback edit-conflict block |
| Phase 04 benchmarks (`benchmarks/run.mjs`)                                   | Verified           | `install`, `sharing`, `migration` recorded in `docs/phase-04/benchmarks.md`         |
| Web docs (15 routes), `/app/storage` viewer & Playwright E2E (`apps/web`)    | Verified           | `62/62` Next.js routes built; `10/10` Playwright E2E passed (`360px`–`1920px`)      |
| Desktop Phase 04 views (`apps/desktop`)                                      | Partially verified | `vite build` succeeded (`3.51s`); native Tauri build blocked on MSVC `link.exe`     |

## Phase 03 Milestone Summary

See detailed breakdown and bug fixes in [docs/phase-03/implementation-status.md](phase-03/implementation-status.md).

| Area                                                                                               | Status             | Notes                                                                                                       |
| -------------------------------------------------------------------------------------------------- | ------------------ | ----------------------------------------------------------------------------------------------------------- |
| Protection, policies & disabled scheduling (`@orbit/policies`)                                     | Verified           | `3/3` tests passing; Windows short/canonical path safe                                                      |
| Transaction journal, quarantine, symlink-safe purge & 12 fault-injection hooks (`@orbit/recovery`) | Verified           | `4/4` tests passing; same-volume enforced; `confirmedAttributableRecoveryBytes: null`                       |
| Category A–F classification, containment, immutable plans & locks (`@orbit/cleanup`)               | Verified           | `3/3` tests passing; `--confirm <planId>` enforced; stale plans exit `12`                                   |
| 17-state lifecycle, secret-free hibernation, locked restore, `dev` & bulk (`@orbit/lifecycle`)     | Verified           | `3/3` tests passing; `--ignore-scripts` & `--trust-scripts` defaults                                        |
| Core orchestration & CLI (`@orbit/core`, `apps/cli`)                                               | Verified           | `phase3-cli.test.ts` + `cli-binary.test.ts` passing (`exit 0/1/2/3/10..16/130`)                             |
| Web docs (`/doc/*`), `/app/storage` audit viewer & Playwright E2E (`apps/web`)                     | Verified           | Verified in Phase 03; re-checking with Phase 04 routes                                                      |
| Desktop frontend (`apps/desktop`) & Rust containment crate (`crates/orbit-filesystem`)             | Partially verified | Vite frontend built cleanly; `cargo fmt` passed; native Rust/Tauri build blocked on missing MSVC `link.exe` |

## Phase 02 Milestone Tracker

| Milestone | Scope                                                         | Status             | Notes                                                                                                                                |
| --------- | ------------------------------------------------------------- | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| **P2-01** | Pre-Phase 02 audit (`docs/phase-02/baseline-audit.md`)        | Verified           | Audited Phase 01 baseline, Node `node:sqlite`, `sql.js`, and host MSVC blocker                                                       |
| **P2-02** | Precision 7-measurement contracts (`@orbit/types`)            | Verified           | Lossless base-10 integer string bytes, `MeasurementQuality`, `OrbitAnalysisBundleSchema` (`2.0.0`)                                   |
| **P2-03** | Identity tracking & store inspection (`@orbit/storage`)       | Verified           | `FileIdentityTracker`, external hard-link uncertainty, `.pnpm` / `.pnpm-store` / `_cacache` / Yarn / Bun store inspection            |
| **P2-04** | Duplicate files & packages (`@orbit/duplicates`)              | Verified           | Quick/standard/deep pipeline, sampling, SHA-256, streaming byte verification, mismatch guards, non-executing Yarn PnP detection      |
| **P2-05** | Cross-project dependency matrix (`@orbit/dependencies`)       | Verified           | `buildDependencyMatrix`, declared + installed merge, framework/PM/package/version/volume/duplicate filters & pagination              |
| **P2-06** | Local SQLite indexer & snapshot history (`@orbit/indexer`)    | Verified           | `node:sqlite` + `sql.js` fallback, schema migrations v1, integrity guard, incremental hash cache, `compareStorageSnapshots`          |
| **P2-07** | Inactivity & overlap-aware insights (`@orbit/insights`)       | Verified           | Source-mtime brackets (`0-7`/`8-30`/`31-60`/`61-90`/`90+`/`unknown`), 10 recommendation categories with per-project budget caps      |
| **P2-08** | Safe JSON/CSV/HTML report exports (`@orbit/reports`)          | Verified           | Lossless JSON, CSV formula neutralization, offline CSP-hardened HTML with SVG chart, `--redact-paths`, symlink-safe atomic write     |
| **P2-09** | Core orchestration & Phase 02 CLI (`@orbit/core`, `apps/cli`) | Verified           | `orbit analyze`, `duplicates`, `storage`, `deps`, `insights`, `history`, `index`, `report` verified read-only                        |
| **P2-10** | Web Storage Viewer, Docs & Desktop views                      | Partially verified | `@orbit/ui` charts, `/app/storage` browser importer, 6 `/doc/*` guides, 7 Desktop views verified via Next/Vite; Tauri binary blocked |
| **P2-11** | Win32 & POSIX native engine (`crates/orbit-storage`)          | Partially verified | `windows-sys`Win32 allocation & cloud-placeholder logic implemented & `cargo fmt` verified; `cargo check` blocked without `link.exe` |

## Phase 01 Foundations (Preserved & Verified)

| Milestone | Scope                                           | Status             | Notes                                                                           |
| --------- | ----------------------------------------------- | ------------------ | ------------------------------------------------------------------------------- |
| **01–12** | Monorepo, `@orbit/scanner`, `@orbit/cli`, tests | Verified           | All Phase 01 discovery, stats, doctor, and safety guarantees intact             |
| **13/18** | Native Rust & Tauri packaging                   | Partially verified | Frontend & formatting pass; native Windows compilation requires MSVC `link.exe` |

## Known Host Environment Blocker

- **Windows MSVC Linker (`link.exe`)**: `rustc 1.94.1` and `cargo 1.94.1` are installed with `rustfmt`, and `Cargo.lock` includes `windows-sys 0.59.0`, but `Microsoft.VisualStudio.Component.VC.Tools.x86.x64` (`link.exe`) is absent on this workstation. `pnpm rust:check`, `pnpm rust:clippy`, `pnpm rust:test`, and `pnpm build:desktop` remain blocked on this host until Visual Studio C++ Build Tools are installed.
