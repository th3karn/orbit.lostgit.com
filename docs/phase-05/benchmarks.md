# Orbit Phase 05 Benchmarks & Comparative Results

## Environment

- **OS**: Microsoft Windows 11 Enterprise (`win32`, Build `26300`, `x64`, `4` logical CPUs, `7.65 GiB` RAM)
- **Node.js**: `v26.7.0`
- **Rust**: `rustc 1.94.1` / `cargo 1.94.1` (**compilation BLOCKED**: missing MSVC `link.exe`)

## TypeScript vs Rust Comparison (`pnpm benchmark:compare`)

| Workload                             |                                              TypeScript (ms) | Rust Native (ms) | Difference | Notes                                                                  |
| ------------------------------------ | -----------------------------------------------------------: | ---------------: | ---------- | ---------------------------------------------------------------------- |
| 100 synthetic projects (`300` files) | `359.94` (`compare`; baseline `348.76` cold / `345.15` warm) |      **BLOCKED** | N/A        | `orbit-engine` cannot be compiled on this host without MSVC `link.exe` |

Zero speedup claims are fabricated. Re-run `pnpm benchmark:compare` after installing Visual Studio C++ Build Tools (`Microsoft.VisualStudio.Component.VC.Tools.x86.x64`) or on a Linux/macOS runner with a system linker.
