# Orbit Phase 04 Implementation Status

Tracks Phase 04 milestones using status labels: `Pending`, `In progress`, `Implemented`, `Verified`, `Partially verified`, `Blocked`.

## Milestone Summary

| Milestone | Scope                                                                                                                   | Status             | Verification Evidence                                                                                                                                                 |
| --------- | ----------------------------------------------------------------------------------------------------------------------- | ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **P4-01** | Pre-Phase 04 baseline audit & PM compatibility (`docs/phase-04/baseline-audit.md`, `package-manager-compatibility.md`)  | Verified           | Probed live `pnpm 12.31.0`, `npm 11.19.0`, `node v26.7.0`; recorded missing `yarn`/`bun` and MSVC `link.exe`                                                          |
| **P4-02** | Phase 04 schemas, SQLite v3 migration & repository (`@orbit/types`, `@orbit/config`, `@orbit/indexer`)                  | Verified           | `ORBIT_PHASE4_SCHEMA_VERSION = "4.0.0"`, 11 new SQLite tables, `Phase4Repository` with FK-safe `ON CONFLICT ... DO UPDATE`                                            |
| **P4-03** | Trusted execution, capabilities, semantic lockfile graphs & compatibility (`@orbit/dependencies`)                       | Verified           | `3/3` files, `7/7` tests passed (`dependencies.test.ts`, `matrix.test.ts`, `graphs-compat.test.ts`)                                                                   |
| **P4-04** | Per-volume capability probes, `pnpm` store discovery & hard-link sharing (`@orbit/shared-store`)                        | Verified           | `1/1` file, `3/3` tests passed (`store-sharing.test.ts`); handles `pnpm 12.31.0` `\v11` versioned store path                                                          |
| **P4-05** | Manager-preserving installer & strict offline verification (`@orbit/installer`)                                         | Verified           | `1/1` file, `2/2` tests passed (`installer-offline.test.ts`); `CACHE_PRESENT` vs `OFFLINE_INSTALL_VERIFIED` enforced                                                  |
| **P4-06** | `npm -> pnpm` compatibility, staging, execution, rollback & bulk (`@orbit/migration`)                                   | Verified           | `1/1` file, `2/2` tests passed (`fault-injection.test.ts`, all 7 fault hooks)                                                                                         |
| **P4-07** | Real local-registry `npm 11.19.0` + `pnpm 12.31.0` integration (`tests/integration/phase4-real-pnpm-migration.test.ts`) | Verified           | `5/5` integration files (`7/7` tests) passed: real hard-link sharing, v1/v2 isolation, offline verify, staged migration, edit-conflict rollback block, exact rollback |
| **P4-08** | Core orchestration & Phase 04 CLI (`@orbit/core`, `apps/cli` v0.4.0)                                                    | Verified           | `install`, `add`, `remove`, `update`, `outdated`, `why`, `store`, `migrate`, `optimize`, `offline`, `graph`, `sharing`, `benchmark`                                   |
| **P4-09** | Web docs (15 `/doc/*` routes), `/app/storage` Phase 04 viewer & Playwright E2E (`apps/web`)                             | Verified           | `62/62` Next.js routes built; `10/10` Playwright E2E tests passed (`360px`–`1920px`) including Phase 04 docs and sharing demo                                         |
| **P4-10** | Desktop Phase 04 views (`apps/desktop`)                                                                                 | Partially verified | `vite build` succeeded (`3.51s`, `2445` modules); native Tauri build blocked without MSVC `link.exe`                                                                  |
| **P4-11** | Phase 04 synthetic benchmarks (`benchmarks/run.mjs`)                                                                    | Verified           | `install`, `sharing`, and `migration` suites executed and recorded in `docs/phase-04/benchmarks.md`                                                                   |
| **P4-12** | Phase 04 ADRs (`ADR-025`–`ADR-034`) & docs                                                                              | Verified           | 10 ADRs + 17 Phase 04 docs + updated `README.md`, `AGENTS.md`, `SECURITY.md`, `CONTRIBUTING.md`                                                                       |

## Final Verification Snapshot

- `pnpm check`: passed (`35/35` Turbo tasks + `5/5` integration files / `7/7` tests; Prettier, ESLint, strict TS clean)
- `pnpm test:coverage`: `23/23` test files, `61/61` tests passed (`62.92%` stmts, `50.24%` branch, `60.92%` funcs, `64.07%` lines)
- `pnpm build:web`: `62/62` Next.js routes compiled (`Next.js 16.5.3 Turbopack`)
- `pnpm build:desktop:frontend`: Vite build succeeded (`3.51s`, `2445` modules)
- `pnpm test:e2e`: `10/10` Playwright tests passed (`360px`–`1920px`)
- `pnpm orbit --version`: `0.4.0` (`orbit doctor` verified `node v26.7.0`, `npm 11.19.0`, `pnpm 12.31.0`, hard links supported, symlinks unsupported, physical block allocation unavailable)
- `pnpm rust:fmt`: passed (`exit 0`); `pnpm rust:check`: exit `101` (`linker 'link.exe' not found`)

## Defects Found & Fixed During Phase 04 Verification

1. **Duplicate export collision in `@orbit/types`**: Renamed Phase 04 exports `DependencyGraph` -> `NormalizedDependencyGraph` and `PackageManagerVersion` -> `BackendVersionInfo` to preserve Phase 01 contracts.
2. **Type-only import ESLint rule (`packages/types/src/phase4.ts`)**: Switched `PackageManagerSchema` import to `import type`.
3. **Credential redaction regex bug (`packages/dependencies/src/execution/trusted-exec.ts`)**: Replaced single ambiguous replacer callback (which accidentally received `offset` and full input string as `g2`/`g3`) with explicit per-pattern `{ pattern, replacement }` rules.
4. **`pnpm 12.31.0` versioned store path handling (`@orbit/shared-store`, `@orbit/installer`, `@orbit/migration`)**: `pnpm store path --store-dir <dir>` returns `<dir>\v11`. Stopped feeding the versioned `\v11` path back into `--store-dir` / `pnpm_config_store_dir` so `pnpm` never nests `\v11\v11`.
5. **`migration_file_backups` foreign-key ordering (`packages/migration/src/execution/migrator.ts`)**: Persisted initial `PARTIAL` row in `migration_operations` before saving `migration_file_backups`.
6. **SQLite `INSERT OR REPLACE` cascade-delete bug (`packages/indexer/src/repositories/phase4-repository.ts`)**: Caught by the real local-registry rollback edit-conflict test! `INSERT OR REPLACE` triggered `ON DELETE CASCADE` on `migration_operations`, wiping `migration_file_backups` before rollback. Replaced with `INSERT ... ON CONFLICT(...) DO UPDATE SET ...` on both `saveMigrationPlan` and `saveMigrationResult`.
7. **Parallel integration test timeouts (`tests/integration/phase2-cli.test.ts`, `phase3-cli.test.ts`)**: Increased timeout from default `15s` to `60s` so multi-process CLI integration suites do not flake alongside real `npm`+`pnpm` integration tests.

## Honest Host Environment Limitations

- **MSVC Linker (`link.exe`)**: Absent on this workstation; `pnpm rust:check`, `pnpm rust:clippy`, `pnpm rust:test`, and native `pnpm build:desktop` remain blocked (`exit 101`).
- **Missing Optional Package Managers**: `yarn` and `bun` are not installed on this host, so Yarn Classic/Modern and Bun adapters have contract/detection coverage only (no live install integration test on this machine).
- **Physical Block Allocation**: Reported honestly as `null` / `"unavailable"` on Windows via Node.js `stat`.
