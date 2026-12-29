# Orbit Phase 11 — Orbit Studio Implementation Status

**Date:** 2026-12-29  
**Version:** `0.6.0` (Phase 11 Orbit Studio foundation)

## Verified vs Blocked Matrix

| Area                                                                                                                          | Status                                | Notes                                                                                                                           |
| ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `@orbit/studio-contracts` (tokens, save tracker, shortcuts, preview/realtime origin checks, migration `0009` checks)          | **Verified**                          | `3/3` unit tests, build, lint, typecheck                                                                                        |
| `services/workspace-agent` (contained FS, symlink rejection, atomic revision-aware save, conflict detection, excluded search) | **Verified (Isolated Temp Fixtures)** | `1/1` integration test inside `os.tmpdir()`; host shell disabled                                                                |
| `services/realtime-gateway` & `services/preview-gateway`                                                                      | **Build & Preflight Verified**        | Origin checks, 256 KiB cap, zero cookie forwarding; live WS/proxy **BLOCKED**                                                   |
| `supabase/migrations/0009_orbit_studio.sql`                                                                                   | **Static Verified / Runtime Blocked** | Live Postgres apply & RLS **BLOCKED** (no Docker/Supabase CLI)                                                                  |
| Studio Web Shell (`/app/workspaces/[id]/studio`, `/settings`, `/history`) & APIs                                              | **Build & E2E Verified**              | Orbit Dark tokens (`#090B0F`, `#0B0D11`, `#8B5CF6`), command palette, split panes, responsive preview presets                   |
| Local `monaco-editor` web workers / `xterm.js` live PTY / isolated preview iframe                                             | **BLOCKED / Deferred**                | Deferred until Phase 10 isolated Linux runtime & preview origin exist (no external CDN loading or fake terminal/preview output) |
