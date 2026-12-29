# Orbit Phase 06 Baseline Audit

Date: `2026-12-29`  
Previous State: Phases 01–05 (`v0.5.0`)

## Existing Desktop State Found

- `apps/desktop/src/App.tsx`: Single ~1,500-line file combining sidebar, 18 nav entries, report viewer, and settings.
- `apps/desktop/src/bridge.ts`: Wired only to 2 Phase 01 Tauri commands (`get_orbit_desktop_status`, `preview_directory_markers`), missing Phase 05 engine health, resource metrics, profile selection, cancellation, and native scan commands.
- `apps/desktop/src-tauri/tauri.conf.json`: Version `0.1.0`, `1200×800`, `bundle.active: false`, missing publisher/copyright/description metadata.
- `apps/desktop/src-tauri/icons/`: Tiny flat placeholder PNG (`104 B`) and ICO (`126 B`).
- **Host Native Blockers (unchanged from Phase 05)**:
  1. MSVC `link.exe` (Visual Studio C++ Build Tools) is absent on this Windows 11 host (`cargo check` exit `101`).
  2. Transitive Tauri dependency `cargo-platform@0.3.5` requires `rustc >= 1.97` (host has `rustc 1.94.1`).

## Actions Executed in Phase 06

- Refactored `apps/desktop/src/` into modular components (`types/`, `bridge/`, `stores/`, `components/layout/`, `components/navigation/`, `features/onboarding/`, `features/settings/`, `features/views/`).
- Upgraded `scripts/generate-desktop-icons.mjs` to generate crisp anti-aliased Orbit orbital-ring raster icons (`32x32.png`, `128x128.png`, `icon.png` 512px, multi-resolution `icon.ico`).
- Wired all Phase 05 Tauri IPC commands into `apps/desktop/src/bridge/native-bridge.ts` with honest browser-preview states.
- Updated `tauri.conf.json` to `0.6.0`, `1440×900` (`minWidth: 960`, `minHeight: 640`), `bundle.active: true`, full metadata, multi-size icons, and strict CSP while keeping least-privilege `core:default` permissions.
