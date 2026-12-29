# AGENTS.md — AI Coding Conventions for Orbit

This file guides automated coding agents working inside the **Orbit** monorepo by LostGit Solutions.

## 1. Repository Architecture & Single-Domain Routing

- **Monorepo tooling**: `pnpm` workspaces + Turborepo + Cargo workspaces. Never introduce `npm` or `yarn` lockfiles.
- **Single-domain Next.js app (`apps/web`)**: Serves marketing (`/`), documentation (`/doc/*`), auth (`/login`, `/signup`, `/forgot-password`), cloud dashboard shell (`/app/*`), and versioned API (`/api/v1/*`) beneath `https://orbit.lostgit.com`.
- **Independent apps**: `apps/cli` (`orbit` compiled via `tsup` without requiring Rust) and `apps/desktop` (Tauri 2 + Vite + React). Never import Node.js `fs`/`path` modules into `apps/desktop/src/` or browser bundles.
- **Internal packages (`@orbit/*`, marked `private: true`)**:
  - `types`: Pure TypeScript models, `OrbitError`, and Zod boundary schemas.
  - `config`: Browser-safe constants in `@orbit/config`; Node fs config loading in `@orbit/config/node`.
  - `logger`: Structured stderr logging with secret redaction.
  - `storage`: IEC byte formatting (`B`..`PiB`), symlink-safe directory measurement, `FileIdentityTracker`, store recognition, and 7-measurement reports.
  - `dependencies`: Read-only adapters (`npm`, `pnpm`, `yarn`, `bun`), cross-project dependency matrix, and future lifecycle stubs.
  - `cache`: Read-only cache discovery and dry-run plan generation.
  - `scanner`: Iterative BFS project & framework discovery engine.
  - `duplicates`: Read-only staged duplicate file (`quick`/`standard`/`deep`) and installed package analyzer.
  - `indexer`: Persistent local SQLite index (`node:sqlite` + `sql.js`), incremental hash cache, and snapshot comparison.
  - `insights`: Source-mtime inactivity brackets and explainable overlap-aware optimization recommendations.
  - `reports`: Lossless JSON, formula-safe CSV, CSP-hardened HTML report formatters, `--redact-paths`, and atomic safe writer.
  - `policies`: Built-in protection rules (`src`, `.env*`, `.git`, lockfiles, DBs, critical system roots), user project protections, maintenance policies, and disabled-by-default scheduling foundation.
  - `recovery`: Durable SQLite transaction journal, test-only `FaultInjector`, same-volume atomic directory quarantine, conflict-safe restore, symlink-non-following tree removal, and crash reconciliation.
  - `cleanup`: Category A–F classification, ancestor non-following containment validation, digested dry-run planning, explicit `--confirm <planId>` validation, cross-process locks, and gated execution.
  - `lifecycle`: 17-state persistent lifecycle machine, restoration readiness, secret-free hibernation manifests, locked package manager restoration (`npm ci`, `pnpm`, Yarn, Bun), `orbit dev`, and bulk orchestration.
  - `shared-store`: Per-volume filesystem capability probing, `pnpm` store discovery (`store path` / `store status`), hard-link vs distinct-copy sharing measurement, and cross-volume detection.
  - `installer`: Manager-preserving installation planner & runner (`orbit install`, `add`, `remove`, `update`, `outdated`, `why`) and isolated offline verification (`CACHE_PRESENT` vs `OFFLINE_INSTALL_VERIFIED`).
  - `migration`: Evidence-based `npm -> pnpm` compatibility assessment, isolated staging (`pnpm import` + frozen install + semantic graph diff), journaled migration execution, edit-conflict-safe rollback, and bulk orchestration.
  - `native-engine`: Versioned NDJSON IPC protocol contracts (`1.0.0`), trusted `orbit-engine` binary resolver, `ECO`/`BALANCED`/`PERFORMANCE` resource budgets, and `--engine auto|native|typescript` fallback.
  - `auth`: Pure TypeScript RBAC roles (`OWNER`/`ADMIN`/`MEMBER`/`VIEWER`), permission matrix, Zod auth/API schemas, cloud environment state machine, PAT evaluation helpers, and preference sync merge logic.
  - `database`: Typed Supabase `Database` contracts (manually authored until `pnpm db:types` runs against local Supabase) and explicit DTO mappers.
  - `github`: Browser-safe GitHub App contracts, least-privilege permissions, error codes, env state machine, and `CloudRepositorySource` handoff; server-only Octokit & webhook HMAC verification in `@orbit/github/server`.
  - `repository-analysis`: Bounded static, non-executing analysis of package manifests, lockfiles, frameworks, monorepos, and runtime requirements.
  - `cloud-contracts`: Deployment modes, 22-state workspace lifecycle FSM, capability-based admission guard, approved templates, explicit MiB/GiB profiles, preview origin contract, and ANSI sanitizer.
  - `runtime-provider`: Typed `RuntimeProvider` interface, fail-closed `LocalDockerRuntimeProvider`, and test-only `FixtureRuntimeProvider` (`simulated: true`).
  - `studio-contracts`: Orbit Studio design tokens, save tracker, shortcut registry, realtime envelope schemas, and isolated preview origin validator.
  - `build-contracts`: Versioned `BuildSpec`, transition table, canonical SHA-256 cache keys, invalidation explainer, monorepo DAG planner, and chunked secret redactor.
  - `artifact-storage`: Atomic local private object storage provider (SHA-256 verified, GC-safe) and fail-closed Cloudflare R2 boundary.
  - `self-host`: Self-hosting config contracts, secret generation & redaction, AES-256-GCM backup/restore, single-use operator enrollment, data-class storage accounting, locked upgrade/rollback, and host doctor.
  - `billing`: Server-owned versioned plan catalog (integer minor units), atomic quota & spending-cap ledger/reservations, Razorpay Test Mode + CI adapter, idempotent webhook coordinator, and reconciliation engine.
  - `core`: High-level `OrbitEngine` (`scan`, `analyzeWorkspace`, `doctor`, stats aggregation) plus Phase 03 cleanup/hibernation/recovery and Phase 04 shared-store/installer/migration orchestration.
  - `ui`: Shared React + Tailwind v4 + Radix primitives + browser-safe charts (`packages/ui/src/tokens.css`).
- **Rust Crates (`crates/*`)**: 12 acyclic crates (`orbit-contracts`, `orbit-platform`, `orbit-filesystem`, `orbit-scanner`, `orbit-storage`, `orbit-duplicates`, `orbit-indexer`, `orbit-runtime`, `orbit-watcher`, `orbit-core`, `orbit-bridge`, `orbit-engine`). Zero competing SQLite writers; Win32 metadata handles use RAII `OwnedWinHandle`.

## 2. Architecture Decisions & Honest Status

- Preserve [docs/architecture/decisions/](docs/architecture/decisions/) (ADR-001 through ADR-052) and update [docs/implementation-status.md](docs/implementation-status.md) when completing milestones.
- Always distinguish **Available**, **Foundation**, and **Planned** capabilities. Never disguise mock data or unfinished features as working integrations.

## 3. Required Commands

- `pnpm build:cli` — Build workspace libraries and CLI binary.
- `pnpm build:web` — Production build for `apps/web`.
- `pnpm build:desktop:frontend` / `pnpm build:desktop` — Vite frontend build / full Tauri native build.
- `pnpm check` / `pnpm check:all` — Portable quality gates (`format:check`, `lint`, `typecheck`, `test:unit`, `test:integration`) and full verification including Playwright & Rust.
- `pnpm rust:fmt` / `pnpm rust:check` / `pnpm rust:clippy` / `pnpm rust:test` — Rust formatting, checks, lints, and tests.

## 4. Testing Rules & Strict TypeScript

- Keep strict TypeScript (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitOverride`, `useUnknownInCatchVariables`) and ESLint rules intact; never weaken compiler configs to silence errors.
- All filesystem, benchmark, and CLI tests must create isolated temporary fixtures in `os.tmpdir()` and clean them up in `afterEach`/`finally`.
- Never run scans, benchmarks, or cleanup code against developer projects outside temp dirs.
- Report native/desktop checks honestly if toolchain prerequisites (such as MSVC `link.exe`) are missing.

## 5. Storage Accuracy & Security Boundaries

- Never equate summed logical `node_modules` sizes with physical disk consumption.
- Track `(dev, ino)` + `nlink` where supported and return `null` / `"unavailable"` when physical block allocation cannot be measured.
- Never follow symlinks or Windows junctions by default.
- Never read `.env*` files, execute `package.json` scripts, execute project-local `./node_modules/.bin` executables, or execute imported user repository code inside `apps/web`.
- Never invent user counts, testimonials, benchmarks, GitHub stars, or storage savings.
- Always preserve existing user code and unrelated changes.
