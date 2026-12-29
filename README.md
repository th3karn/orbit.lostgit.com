# Orbit by LostGit Solutions

**Install once. Build everywhere.**

Orbit is an open-source developer workspace and dependency storage intelligence platform by **LostGit Solutions** ([https://orbit.lostgit.com](https://orbit.lostgit.com)). Phase 01 established the monorepo, project discovery scanner, shared design system, single-domain Next.js web application, and Tauri 2 desktop foundation. Phase 02 adds lossless storage accounting across seven measurement concepts, hard-link identity tracking, staged duplicate file and package detection, persistent local SQLite indexing with snapshot history, overlap-aware optimization recommendations, JSON/CSV/HTML exports, and client-side visualization. Phase 03 adds guarded safe cleanup (`clean`, `plan`), project dependency hibernation (`sleep`), lockfile-pinned dependency restoration & trusted workflow (`wake`, `dev`), same-volume quarantine & recovery (`recovery`), durable SQLite transaction journals (`operations`), project protection (`protect`), and maintenance policy contracts (`policy`, `schedule`). Phase 04 adds shared `pnpm` store discovery & cross-project hard-link sharing measurement (`@orbit/shared-store`), normalized lockfile dependency graphs & compatibility assessment (`@orbit/dependencies`), manager-preserving installation & isolated offline verification (`@orbit/installer`), and staged, journaled, edit-conflict-safe `npm -> pnpm` migration with rollback (`@orbit/migration`).

---

## Core Problem

Developers managing dozens or hundreds of Next.js, React, Vite, and MERN repositories commonly lose tens or hundreds of gigabytes to duplicated `node_modules` trees, framework caches (`.next`, `.turbo`, `.vite`), and stale build outputs. Standard OS file explorers also double-count hard-linked files (such as `pnpm` stores), obscuring real disk consumption.

---

## Feature Availability

| Capability                                       | Status                   | Details                                                                                                                                                      |
| ------------------------------------------------ | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Project Discovery (`@orbit/scanner`)             | Available                | Iterative BFS scanner for npm, pnpm, Yarn, Bun, 16 frameworks, technologies, and workspaces                                                                  |
| Seven Storage Measurements (`@orbit/storage`)    | Available                | Lossless `bigint` string reporting, `(volume, fileId)` identity deduplication, store recognition, explicit uncertainty                                       |
| Duplicate Files & Packages (`@orbit/duplicates`) | Available                | Staged `quick`/`standard`/`deep` pipelines with SHA-256, byte-by-byte verification, mismatch & Yarn PnP guards                                               |
| Dependency Matrix (`@orbit/dependencies`)        | Available (Read-Only)    | Cross-project declared + installed dependency queries (`--package`, `--framework`, `--pm`, `--duplicates-only`)                                              |
| Persistent SQLite Index (`@orbit/indexer`)       | Available                | Zero-C++-build `node:sqlite` + `sql.js` fallback in AppData, WAL mode, incremental hashing, snapshot history deltas                                          |
| Insights & Recommendations (`@orbit/insights`)   | Available (Read-Only)    | Source-mtime inactivity brackets and overlap-adjusted optimization opportunities across 10 categories                                                        |
| Safe Report Exports (`@orbit/reports`)           | Available                | Lossless JSON, CSV formula-safe, offline CSP-hardened HTML, `--redact-paths`, symlink-safe atomic writes                                                     |
| Orbit CLI (`@orbit/cli`)                         | Available (`v0.5.0`)     | Phase 01–05 commands including `engine <version/status/capabilities/doctor/profile/tasks/benchmark>` and `--engine auto\|native\|typescript`                 |
| Web App (`@orbit/web`) & Viewer (`/app/storage`) | Available (Local Viewer) | Marketing, docs (`/doc/*`), browser-local JSON report/audit/plan/sharing viewer (`/app/storage`) with zero server uploads                                    |
| Desktop App (`@orbit/desktop`)                   | Foundation (Phase 04)    | Tauri 2 + Vite React workspace with Phase 01–04 views importing local JSON (`tauri build` needs MSVC linker on Windows)                                      |
| Safe Cleanup & Hibernation (`@orbit/*`)          | Available (CLI/Engine)   | Dry-run default, Category A–F classification, `--confirm <planId>`, same-volume quarantine, journal reconciliation, locked restore                           |
| Shared `pnpm` Store & Migration Engine           | Available (CLI/Engine)   | Real `pnpm 12.31.0` store discovery, hard-link sharing proof, isolated `npm -> pnpm` staging, edit-conflict-safe rollback (`yarn`/`bun` unavailable on host) |
| Native Rust Filesystem Engine                    | Partially Verified       | `crates/orbit-storage` Win32 APIs + `crates/orbit-filesystem` containment written; `cargo fmt` passes, `cargo check` blocked without `link.exe`              |
| Cloud Workspaces & Auth                          | Planned (Phases 08–15)   | Isolated workspace services outside Next.js handlers                                                                                                         |

---

## Architecture

```mermaid
flowchart TD
    Monorepo["Orbit Monorepo"] --> Web["Orbit Web (apps/web)"]
    Monorepo --> Desktop["Orbit Desktop (apps/desktop)"]
    Monorepo --> CLI["Orbit CLI (apps/cli)"]
    Monorepo --> Packages["Shared Packages (@orbit/*)"]
    Monorepo --> Crates["Rust Engine Boundaries (crates/*)"]

    CLI --> Core["@orbit/core"]
    Core --> Scanner["@orbit/scanner"]
    Core --> Storage["@orbit/storage"]
    Core --> Duplicates["@orbit/duplicates"]
    Core --> Indexer["@orbit/indexer"]
    Core --> Insights["@orbit/insights"]
    Core --> Reports["@orbit/reports"]
    Core --> Deps["@orbit/dependencies"]
```

Architecture decision records are documented in [docs/architecture/decisions/](docs/architecture/decisions/).

---

## Installation & Quick Start

```powershell
pnpm install
pnpm build:cli
pnpm orbit --help
pnpm orbit doctor
```

---

## CLI Commands (`v0.5.0`)

```powershell
# Phase 01 & 02 Discovery and Storage Intelligence (read-only)
pnpm orbit scan "D:\Projects" --depth 5 --concurrency 8
pnpm orbit stats "D:\Projects"
pnpm orbit analyze "D:\Projects" --mode standard --incremental
pnpm orbit duplicates "D:\Projects" --mode deep --min-size 4096
pnpm orbit storage "D:\Projects" --redact-paths
pnpm orbit deps "D:\Projects" --duplicates-only --framework Next.js
pnpm orbit insights "D:\Projects"
pnpm orbit history "D:\Projects"
pnpm orbit history --compare snap_a,snap_b
pnpm orbit index status
pnpm orbit index rebuild
pnpm orbit report "D:\Projects" --format json --redact-paths --output orbit-report.json
pnpm orbit report "D:\Projects" --format html --redact-paths --output orbit-report.html
pnpm orbit report "D:\Projects" --format csv --section recommendations --output recs.csv

# Phase 03 Safe Cleanup, Hibernation, Restoration & Recovery
pnpm orbit status "D:\Projects"
pnpm orbit clean "D:\Projects\my-app" --caches
pnpm orbit plan show <planId>
pnpm orbit plan apply <planId> --confirm <planId>
pnpm orbit sleep "D:\Projects\my-app" --dry-run
pnpm orbit wake "D:\Projects\my-app" --verify
pnpm orbit dev "D:\Projects\my-app" --dry-run
pnpm orbit recovery list
pnpm orbit recovery restore <quarantineId>
pnpm orbit recovery purge <quarantineId> --confirm-purge <quarantineId>
pnpm orbit protect "D:\Projects\production-api" --scope full-project
pnpm orbit operations pending
pnpm orbit operations reconcile
pnpm orbit policy show
pnpm orbit schedule status

# Phase 04 Shared Dependency Engine, Installation & Migration
pnpm orbit store path "D:\Projects\my-app"
pnpm orbit store capabilities "D:\Projects\my-app"
pnpm orbit install "D:\Projects\my-app" --dry-run
pnpm orbit add "D:\Projects\my-app" express --dry-run
pnpm orbit graph "D:\Projects\my-app" --package express
pnpm orbit sharing "D:\Projects"
pnpm orbit optimize "D:\Projects"
pnpm orbit offline check "D:\Projects\my-app"
pnpm orbit offline verify "D:\Projects\my-app"
pnpm orbit migrate check "D:\Projects\npm-app"
pnpm orbit migrate plan "D:\Projects\npm-app" --to pnpm
pnpm orbit migrate stage <migrationPlanId>
pnpm orbit migrate apply <migrationPlanId> --confirm <migrationPlanId>
pnpm orbit migrate rollback <migrationId> "D:\Projects\npm-app"

# Phase 05 Native Rust Engine Bridge & Diagnostics
pnpm orbit engine doctor
pnpm orbit engine capabilities
pnpm orbit engine profile balanced
pnpm orbit scan "D:\Projects" --engine auto
pnpm orbit scan "D:\Projects" --engine native
pnpm benchmark:compare
```

### Exit Codes

- `0`: Successful completion
- `1`: Failure or unreadable root / corrupted SQLite index
- `2`: Invalid CLI arguments or configuration
- `3`: Completed with recoverable partial failures
- `10`: Explicit authorization required
- `11`: Unsafe filesystem candidate or unsupported platform boundary
- `12`: Stale, modified, or expired plan
- `13`: Target project is protected
- `14`: Dependency restoration blocked
- `15`: Cross-process operation lock conflict
- `16`: Pending incomplete journal recovery required
- `130`: Interrupted cleanly (`Ctrl+C`)

**Planned future commands:** `cloud`, `workspace`, `runtime`.

---

## Testing & Benchmarks

```powershell
pnpm check                 # format:check, lint, typecheck, test:unit, test:integration
pnpm test:e2e              # Playwright browser & /app/storage E2E suite
pnpm test:coverage         # Vitest coverage
pnpm benchmark             # 10-project discovery benchmark in os.tmpdir()
pnpm benchmark:storage     # Hard-link & identity tracking benchmark
pnpm benchmark:duplicates  # Quick vs standard vs deep duplicate benchmark
pnpm benchmark:incremental # Cold vs SQLite-cached incremental benchmark
pnpm benchmark:cleanup     # Synthetic cleanup planning & quarantine benchmark
pnpm benchmark:hibernation # Synthetic sleep & quarantine restore benchmark
pnpm benchmark:install     # Local mock-registry npm vs pnpm install benchmark
pnpm benchmark:sharing     # Local mock-registry npm vs pnpm hard-link sharing benchmark
pnpm benchmark:migration   # Local mock-registry npm -> pnpm stage/apply/rollback benchmark
pnpm rust:fmt              # Cargo formatting check
pnpm rust:check            # Requires MSVC link.exe on Windows
```

---

## Licensing

License: **Pending owner approval** (`Apache-2.0` vs `AGPL-3.0` candidate options under review).
