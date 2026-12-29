# Orbit Phase 04 Benchmarks (Synthetic Local-Registry Measurements)

All Phase 04 benchmarks execute inside isolated `os.tmpdir()` directories against an in-process Node.js HTTP mock npm registry (`127.0.0.1`, ephemeral port) using `scriptsDisabled: true` (`--ignore-scripts`, `--ignore-pnpmfile`). Zero external networks, zero personal repositories, and zero global package manager configs are touched.

## Host Environment

- **Platform**: `win32` (`x64`)
- **Node.js**: `v26.7.0`
- **Package Managers**: `pnpm 12.31.0`, `npm 11.19.0` (`yarn` and `bun` unavailable on this host)
- **Physical Allocation Measurement**: `allocatedBytes: null` (Windows NTFS physical block allocation requires native Win32 APIs in Rust; currently blocked on host without MSVC `link.exe`)
- **Fixture**: 3 synthetic packages (`bench-alpha`, `bench-beta`, `bench-gamma`), each containing a `65,536`-byte `bundle.bin` payload filled with identical byte pattern `0x42`

> **Honest Interpretation Note:** Because all three synthetic packages intentionally share identical `bundle.bin` payload bytes, `pnpm`'s content-addressable store deduplicates not only across the 4 projects but also across the 3 packages themselves. Real-world npm/Next.js savings vary substantially by dependency overlap, lockfile versions, native binaries, and filesystem volume layout.

## 1. Installation Timing (`node ./benchmarks/run.mjs --suite install`)

| Mode                                       | Runs | Min (ms) | Median (ms) | Max (ms) |
| ------------------------------------------ | ---: | -------: | ----------: | -------: |
| `npm install` (cold, local mock registry)  |    3 |   984.97 |    1,038.79 | 1,048.53 |
| `pnpm install` (cold, isolated store)      |    3 |   188.91 |      205.98 |   216.85 |
| `pnpm install` (warm, shared store)        |    3 |   118.58 |      121.90 |   240.87 |
| `pnpm install --offline --frozen-lockfile` |    3 |    93.66 |      101.00 |   114.02 |

## 2. Cross-Project Sharing (`node ./benchmarks/run.mjs --suite sharing`)

4 projects per backend installing the 3 synthetic packages into isolated `os.tmpdir()` directories:

| Backend | Sharing State                    | Total Logical Bytes | Unique Identity Bytes | Allocated Bytes | Shared File Count | External Links |
| ------- | -------------------------------- | ------------------: | --------------------: | --------------: | ----------------: | -------------: |
| `npm`   | `DISTINCT_FILE_IDENTITIES`       |             791,364 |               791,364 |          `null` |                 0 |              — |
| `pnpm`  | `SHARED_FILE_IDENTITY_CONFIRMED` |             802,632 |                80,680 |          `null` |                36 |              7 |

## 3. Migration Lifecycle (`node ./benchmarks/run.mjs --suite migration`)

Single 3-package `npm -> pnpm` migration with isolated staging, exact backup, same-volume quarantine, final real-location frozen install, and full rollback:

| Stage                                                              | Duration (ms) | Status        |
| ------------------------------------------------------------------ | ------------: | ------------- |
| `createMigrationPlan`                                              |        274.24 | `PLANNED`     |
| `stageMigrationInIsolation` (`pnpm import` + frozen install)       |        271.53 | `STAGED`      |
| `executeAuthorizedMigration` (backup + quarantine + final install) |        143.96 | `COMPLETED`   |
| `rollbackMigration` (restore backup + quarantine)                  |         10.70 | `ROLLED_BACK` |

## Limitations

- These timings measure small synthetic fixtures over localhost HTTP without lifecycle scripts or native compilation; they do not predict large real-world Next.js or monorepo install times over the public npm registry.
- No percentage disk-savings claims are extrapolated from synthetic `0x42` payloads to production repositories.
- Re-run locally with `pnpm benchmark:install`, `pnpm benchmark:sharing`, and `pnpm benchmark:migration`.
