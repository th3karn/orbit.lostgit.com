# Phase 04 Known Limitations

1. **Host Toolchains**: `yarn` and `bun` are not installed on this workstation; their adapters are unit/contract-tested rather than live-integration-tested.
2. **Rust / Tauri Native Linker**: MSVC `link.exe` remains absent on this Windows host, blocking `cargo check`/`clippy`/`test` and native `tauri build`.
3. **Desktop Sidecar Execution**: `apps/desktop` implements all Phase 01–04 views safely via JSON report import with zero Node `fs`/`path` in renderer code; direct sidecar execution awaits Phase 06.
4. **Windows Physical Allocation & CoW**: Node.js `stat` cannot report NTFS allocated block counts or copy-on-write clone extents (`allocatedBytes: null`, `supportsCopyOnWrite: "unknown"`).
5. **Automated Migration Scope**: Only `npm -> pnpm` is automated in Phase 04; Yarn/Bun migrations remain manual review / unsupported.
6. **Automatic Store Pruning**: Intentionally disabled because Orbit cannot guarantee visibility into every repository on a developer's machine using a shared store.
