# Orbit Phase 05 Baseline Audit

Date: `2026-12-28`  
Repository: `orbit` (`c:\Users\HP OC\Desktop\orbit.lostgit.com`)  
Phase Audited: Phases 01–04 (`v0.4.0`)

## 1. Host Environment & Toolchain

| Component              | Detected Value                                                                                     |
| ---------------------- | -------------------------------------------------------------------------------------------------- |
| Operating System       | Microsoft Windows 11 Enterprise (Build `26300`, 64-bit)                                            |
| Logical CPUs           | `4`                                                                                                |
| Total / Free RAM       | `7.65 GiB` total / `~0.80 GiB` free at audit time                                                  |
| Node.js                | `v26.7.0`                                                                                          |
| Package Manager        | `pnpm 12.31.0` (`npm 11.19.0`; `yarn` and `bun` missing)                                           |
| Rust Toolchain         | `rustc 1.94.1` / `cargo 1.94.1` (`stable-x86_64-pc-windows-msvc`)                                  |
| Installed Rust Targets | `x86_64-pc-windows-msvc`                                                                           |
| Native C/C++ Linker    | **None detected** (`link.exe`, `gcc.exe`, `clang.exe`, `lld.exe`, `rust-lld.exe` absent on `PATH`) |

## 2. Existing Phases 01–04 Status

- **TypeScript Monorepo (`pnpm check`)**: Verified clean (`35/35` Turbo tasks + `5/5` integration test files / `7/7` tests).
- **Web Application (`apps/web`)**: Verified clean (`62/62` Next.js 16.5.3 Turbopack routes; `10/10` Playwright E2E).
- **Desktop Frontend (`apps/desktop`)**: Vite frontend verified (`3.51s`); native Tauri compilation blocked by missing MSVC `link.exe`.
- **Rust Workspace (`Cargo.toml`)**:
  - `crates/orbit-core` (`0.1.0`): platform info (`native_engine_phase: "phase-1-boundary"`), IEC byte formatter, `OrbitCoreError`.
  - `crates/orbit-scanner` (`0.1.0`): shallow `inspect_directory_markers`, excluded dir & marker constants.
  - `crates/orbit-storage` (`0.1.0`): `FileAllocationProvider` trait, POSIX `stat.blocks()` + Win32 `GetFileInformationByHandleEx` (`windows-sys 0.59`).
  - `crates/orbit-filesystem` (`0.1.0`): non-following `verify_contained_target` containment checker.
  - `apps/desktop/src-tauri` (`0.1.0`): 2 commands (`get_orbit_desktop_status`, `preview_directory_markers`).

## 3. Baseline Findings & Defects Identified

| Severity                    | Area                      | Finding                                                                                                                                                                                                                      |
| --------------------------- | ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Critical (Host Blocker)** | Build toolchain           | No MSVC `link.exe` (or GNU/LLVM linker) is installed on this Windows host. `cargo check`, `cargo clippy`, `cargo test`, and `tauri build` fail at build-script linking (`exit 101`). `cargo fmt --all --check` runs cleanly. |
| **High**                    | `crates/orbit-storage`    | Raw Win32 `HANDLE` is closed manually via `CloseHandle` instead of an RAII guard; no SHA-256 streaming duplicate engine, task scheduler, resource profiles, or watcher exist yet.                                            |
| **High**                    | Cross-language parity     | No shared versioned native engine protocol (`orbit-contracts`), IPC binary (`orbit-engine`), or TypeScript adapter (`@orbit/native-engine`) exists yet.                                                                      |
| **Medium**                  | `crates/orbit-core`       | `OrbitPlatformInfo::detect()` still reports `phase-1-boundary` and does not expose CPU count, protocol version, or resource profiles.                                                                                        |
| **Medium**                  | Memory & Concurrency      | Current TypeScript scanner/duplicate pipelines allocate JS strings and objects per filesystem entry inside Node.js heap; no native bounded queue, worker budget, or cooperative pause/cancel coordinator exists.             |
| **Medium**                  | Desktop IPC               | `apps/desktop/src-tauri` exposes only 2 Phase 01 commands and no engine health, task monitor, resource metrics, or watcher commands.                                                                                         |
| **Low**                     | `crates/orbit-filesystem` | Declares `windows-sys` dependency in `Cargo.toml` even though `lib.rs` currently uses only `std::os::windows::fs::MetadataExt`.                                                                                              |
| **Low**                     | Host resource pressure    | Free RAM measured at `~0.80 GiB` on a 4-CPU / 7.65 GiB laptop — reinforces conservative bounded defaults for the `BALANCED` profile and opt-in guards for large benchmarks.                                                  |

## 4. Database Ownership Decision

Authoritative SQLite ownership stays coordinated cleanly:

- **TypeScript (`@orbit/indexer`)** remains the authoritative owner of Phases 02–04 operational tables (`projects`, `snapshots`, `cleanup_plans`, `operation_journal`, `quarantine_entries`, `migration_plans`, `migration_operations`, etc.) with zero destructive schema resets.
- **Rust (`crates/orbit-indexer`)** implements a standalone native metadata batch/schema contract (`native_file_metadata`, `native_scan_runs`, `native_invalidation_queue`) using non-destructive WAL-compatible SQL helpers behind an explicit `rusqlite` feature gate (no competing live writer unless explicitly enabled).

## 5. Honest Verification Strategy for This Host

Because MSVC `link.exe` is absent on this workstation:

1. All Rust crates will be authored cleanly, formatted with `cargo fmt --all --check`, and audited carefully for strict ownership, RAII safety, zero unnecessary `unsafe`, and stdlib-first minimal dependencies (no unverified external crate downloads).
2. We will NOT claim `cargo check`, `cargo clippy`, `cargo test`, or native release binary compilation passed on this host — those remain explicitly marked **BLOCKED** pending Visual Studio C++ Build Tools (or Linux/macOS CI runners).
3. All TypeScript native-engine contracts, framed NDJSON IPC client/protocol validation, engine selection (`auto`/`native`/`typescript`), graceful missing-binary fallback, CLI `orbit engine *` diagnostics, Desktop performance dashboard views, differential parity harness, and baseline benchmarks will be **executed and verified live**.
