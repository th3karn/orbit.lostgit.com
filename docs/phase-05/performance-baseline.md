# Orbit Phase 05 Performance Baseline (TypeScript)

Measured before implementing native Rust execution paths. All benchmarks ran inside isolated `os.tmpdir()` directories with zero real developer repositories touched.

## Benchmark Environment

- **Date**: `2026-12-28`
- **OS**: Microsoft Windows 11 Enterprise (`win32`, Build `26300`, `x64`)
- **CPU / RAM**: `4` logical CPUs, `7.65 GiB` total RAM (`~0.80 GiB` free during run)
- **Runtime**: Node.js `v26.7.0`, `pnpm 12.31.0`
- **Cache Condition**: Cold vs warm process-local runs inside freshly created `os.tmpdir()` fixtures (no privileged OS disk cache flushes)

## Measured TypeScript Baseline

| Workload                                     | Fixture Size                      |                         Cold / First Run (ms) | Warm / Incremental Run (ms) | RSS Delta (bytes) | Throughput / Notes                                                  |
| -------------------------------------------- | --------------------------------- | --------------------------------------------: | --------------------------: | ----------------: | ------------------------------------------------------------------- |
| Project Discovery (`--scenario 10`)          | 10 projects, 30 files, 30 dirs    |                                      `123.46` |                     `38.52` |       `5,783,552` | `0` errors; warm `~779` files/s                                     |
| Project Discovery (`--scenario 100`)         | 100 projects, 300 files, 300 dirs |                                      `348.76` |                    `345.15` |       `6,316,032` | `0` errors; `~869` files/s                                          |
| Storage & Identity (`--suite storage`)       | 20 hard-linked projects           |                                      `380.34` |                    `249.36` |                 — | `20` misses -> `20` index hits; `21` unique IDs, `1` hard-linked ID |
| Duplicate Pipeline (`--suite duplicates`)    | 20 projects                       | quick `202.57` / std `168.55` / deep `170.40` |                           — |                 — | `60` files hashed (std), `40` byte-verified (deep), `2` deep groups |
| Incremental Analysis (`--suite incremental`) | 20 projects                       |                                      `306.07` |                    `284.93` |                 — | `60` misses -> `60` index hits; `60` unique IDs                     |

## Observed Bottlenecks Driving Phase 05

1. **Per-entry JS object/string allocation & GC pressure**: Even on 100 synthetic projects (`300` files), Node.js RSS grows by `~6.3 MiB` per scan pass.
2. **No native Win32 allocation bridge**: `allocatedBytes` remains `null` via Node.js `stat` on Windows.
3. **Node.js runtime startup & single-threaded orchestration**: CLI cold invocation overhead and event-loop contention motivate a standalone Rust native binary for heavy scans and future node-free desktop scans.
4. **No Rust comparative measurement yet**: Native Rust baseline execution is **BLOCKED** on this workstation because MSVC `link.exe` is absent (`cargo check` exits `101`).
