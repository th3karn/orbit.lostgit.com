# Orbit Phase 04 Baseline Audit

Audited on **2026-12-28** before implementing Phase 04 shared dependency management.

## Baseline Status (Phases 01–03)

- **Monorepo**: `pnpm` workspaces (`apps/*`, `packages/*`) + Turborepo + Cargo workspace (`crates/orbit-{core,scanner,storage,filesystem}`).
- **Installed Toolchains**:
  - `node`: `v26.7.0`
  - `pnpm`: `12.31.0` (native `pnpm.exe` available at `%APPDATA%\npm\node_modules\pnpm\pnpm.exe`)
  - `npm`: `11.19.0` (`npm-cli.js` available beside `node.exe`)
  - `yarn` / `bun`: not installed on this workstation (graceful `unsupported` / missing diagnostics expected)
  - `rustc` / `cargo`: `1.94.1` (`cargo fmt` passes; MSVC `link.exe` absent on host so native Rust/Tauri binaries stay blocked)
- **Existing Verified Capabilities**:
  - Phase 01 discovery (`@orbit/scanner`), Phase 02 7-measurement storage intelligence (`@orbit/storage`, `@orbit/duplicates`, `@orbit/indexer`, `@orbit/insights`, `@orbit/reports`), Phase 03 safe cleanup, hibernation, restoration, transaction journal, and same-volume quarantine (`@orbit/policies`, `@orbit/recovery`, `@orbit/cleanup`, `@orbit/lifecycle`, `@orbit/core`, `apps/cli` `v0.3.0`).
  - `pnpm check` passed (`29/29` turbo tasks, `4/4` integration test files / `6/6` tests).
  - `pnpm test:coverage` passed (`18/18` test files / `50/50` tests; `63.46%` stmts, `51.15%` branch, `63.96%` funcs, `64.55%` lines).
  - `pnpm build:web` (`47/47` Next.js routes), `pnpm build:desktop:frontend` (`vite build`), `pnpm test:e2e` (`10/10` Playwright tests) passed.
- **SQLite Schema Version**: Currently `v2` (`project_lifecycle`, `project_protections`, `cleanup_plans`, `operation_journals`, `quarantine_entries`, `hibernation_manifests`, `maintenance_policies`, `storage_recovery_measurements`, etc.). Ready to extend cleanly to `v3` without breaking v1/v2 data.

## Findings & Constraints for Phase 04

1. **Windows Safe Subprocess Spawning (Critical)**: On Windows, `pnpm` and `npm` appear on `PATH` as `.ps1`/`.cmd` shims. Invoking `.cmd` with `execFile` fails without `shell: true` (injection risk). Phase 04 must resolve native `pnpm.exe` or `node.exe <npm-cli.js>`/`<pnpm.cjs>` directly with `shell: false`, never falling back to project-local `./node_modules/.bin`.
2. **pnpm 12.31.0 CLI Surface (High)**: Verified live flags include `--store-dir`, `--state-dir`, `--ignore-workspace`, `--frozen-lockfile`, `--offline`, `--prefer-offline`, `--frozen-store`, `--ignore-scripts`, `--ignore-pnpmfile`, `--node-linker`, `pnpm import`, `pnpm store path`, `pnpm store status`, `pnpm why`, `pnpm list --json`, and `pnpm outdated`.
3. **Host Blocker — MSVC `link.exe` (Medium)**: Native Rust compilation (`orbit-storage`, `orbit-filesystem`, Tauri native bundle) remains blocked on this Windows workstation; portable TypeScript + Node.js filesystem probes remain authoritative.
4. **Lockfile Parsing Quality (Medium)**: `package-lock.json` parses cleanly via `JSON.parse`; `pnpm-lock.yaml` should use a maintained YAML parser (`yaml`) rather than regex scraping.
5. **Phase 03 Prerequisite Gap Check**: `restore.ts` uses `--ignore-scripts` for pnpm; Phase 04 should also add `--ignore-pnpmfile` for untrusted pnpm execution contexts.
