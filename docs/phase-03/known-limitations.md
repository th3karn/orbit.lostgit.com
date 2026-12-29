# Phase 03 Known Limitations

1. **Confirmed Attributable Physical Recovery (`confirmedAttributableRecoveryBytes = null`)**: `fs.statfs` observes whole-volume free space rather than per-extent physical reclamation across external hard links, sparse files, or CoW clones.
2. **Rust / Tauri Native Linker on Host**: `rustc`/`cargo` and `rustfmt` pass formatting checks, while MSVC `link.exe` is absent on this Windows workstation, keeping `pnpm rust:check`, `pnpm rust:clippy`, `pnpm rust:test`, and full `tauri build` packaging uncompiled on this host.
3. **Desktop Sidecar Execution Boundary**: `apps/desktop` implements all 11 views, plan preview confirmation UI, and JSON import (`OrbitAnalysisBundle`, `CleanupPlanV3`, `OperationAuditReport`) safely without Node `fs`/`path` in renderer code; direct Tauri CLI sidecar spawning awaits Phase 06.
4. **Offline Network Reinstallation Dependency**: Project restoration from locked manifests (`npm ci`, `pnpm install --frozen-lockfile`, `yarn`, `bun`) depends on local/cache or upstream registry availability when dependencies are not present in Orbit same-volume quarantine.
5. **Scheduling Remains Disabled by Default**: Phase 03 provides read-only scheduling contracts and preview commands without registering OS background daemons or running silent background purges.
