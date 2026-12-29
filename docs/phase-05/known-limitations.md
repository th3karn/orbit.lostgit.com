# Orbit Phase 05 Known Limitations & Honest Platform Matrix

## Build & Verification Matrix

| Target / Capability                                       | Status on This Host (`win32 x64`) | Notes                                                                                                                                                 |
| --------------------------------------------------------- | --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| TypeScript `@orbit/native-engine` contracts & IPC framing | **Verified**                      | Unit/IPC tests run in Vitest                                                                                                                          |
| CLI `orbit engine *` & `--engine auto/native/typescript`  | **Verified**                      | Tested through compiled `dist/bin.js`                                                                                                                 |
| Desktop `Native Engine` dashboard view (`apps/desktop`)   | **Partially verified**            | Vite frontend builds cleanly; native Tauri binary blocked                                                                                             |
| Rust workspace formatting (`cargo fmt --all --check`)     | **Verified**                      | Executed live                                                                                                                                         |
| Rust compilation (`cargo check` on 12 engine crates)      | **BLOCKED**                       | MSVC `link.exe` (Visual Studio C++ Build Tools) not installed (`exit 101`)                                                                            |
| Rust workspace incl. Tauri (`cargo check --workspace`)    | **BLOCKED**                       | Missing MSVC `link.exe` AND transitive Tauri crate `cargo-platform@0.3.5` requires `rustc 1.97` (host has `rustc 1.94.1`)                             |
| Standalone `orbit-engine` release binary                  | **BLOCKED**                       | Pending MSVC `link.exe` locally or GitHub Actions CI                                                                                                  |
| Linux / macOS native builds & APFS/ext4 probes            | **Not verified locally**          | Configured in `.github/workflows/ci.yml` matrix                                                                                                       |
| Native OS filesystem watcher (`notify`/Win32 RDCW)        | **Foundation**                    | `orbit-watcher` provides coalescing & overflow invalidation coordinator; OS watcher bindings disabled by default (`supportsFilesystemWatcher: false`) |
| Process RSS / CPU % metrics                               | **Platform-dependent**            | Linux reads `/proc/self/statm`; Windows/macOS return `null` honestly without external sampling crates                                                 |
| `yarn` / `bun` live installs                              | **Not verified locally**          | Neither tool is installed on this host                                                                                                                |
