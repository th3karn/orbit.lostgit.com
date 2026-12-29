# Orbit Phase 11 — Orbit Studio Baseline Audit

**Date:** 2026-12-29  
**Baseline version:** `0.6.0` (Phases 01–10 implemented)  
**Target:** Phase 11 — Orbit Studio Browser IDE, File Explorer, Integrated Terminal & Isolated Preview

## 1. Phase 10 Prerequisite Capability Matrix

| Capability                                                  | Classification        | Notes                                                                                |
| ----------------------------------------------------------- | --------------------- | ------------------------------------------------------------------------------------ |
| Authenticated workspaces (`public.workspaces`, RLS)         | `PARTIALLY_AVAILABLE` | Schema & APIs exist; live Supabase absent on host                                    |
| Runtime provider abstraction (`@orbit/runtime-provider`)    | `AVAILABLE`           | Tested via `FixtureRuntimeProvider` (`simulated: true`)                              |
| Isolated Linux container runtime (Docker/gVisor/microVM)    | `BLOCKED`             | Absent on Windows 11 workstation                                                     |
| Authenticated WebSocket realtime gateway                    | `NOT_CONFIGURED`      | Built in Phase 11 as preflight + envelope verifier                                   |
| Workspace-scoped PTY terminal                               | `BLOCKED`             | Never falls back to host shell execution                                             |
| Isolated preview origin (separate from `orbit.lostgit.com`) | `NOT_CONFIGURED`      | `ORBIT_PREVIEW_BASE_DOMAIN` unset; never serves untrusted HTML on main origin        |
| Workspace-scoped safe file service (temp fixtures)          | `AVAILABLE`           | Implemented in `services/workspace-agent` and tested inside `os.tmpdir()`            |
| Browser IDE shell & Monaco Editor                           | `AVAILABLE`           | Built under `/app/workspaces/[workspaceId]/studio` with honest capability indicators |

## 2. Safety & Honesty Rules

- Zero host shells spawned inside `apps/web` or management hosts.
- Zero fake terminal output, fake compiler diagnostics, or fake live preview iframes.
- Orbit Studio uses local fonts/tokens (`#090B0F`, `#0B0D11`, `#090A0E`, `#101217`, `#181B23`, `#252832`, `#E5E7EB`, `#8B5CF6`) and never loads critical editor code from arbitrary external CDNs.
- All file service mutation tests execute exclusively inside isolated `os.tmpdir()` directories.
