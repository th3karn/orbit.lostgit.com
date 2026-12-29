# Orbit System Architecture

## Overview

Orbit is organized as a single `pnpm` + Turborepo + Cargo monorepo separating presentation layers (`apps/*`), domain packages (`packages/*`), and future native performance primitives (`crates/*`).

## Dependency Graph (Acyclic)

```text
@orbit/types
  ├── @orbit/config
  ├── @orbit/logger
  ├── @orbit/cache ─────────┐
  ├── @orbit/dependencies ──┼── @orbit/scanner ──┬── @orbit/policies ──┐
  ├── @orbit/storage ───────┼── @orbit/recovery ──┼── @orbit/cleanup ───┼── @orbit/core ── @orbit/cli
  └── @orbit/indexer ───────┴─────────────────────┴── @orbit/lifecycle ─┤
                                                      @orbit/shared-store
                                                      @orbit/installer
                                                      @orbit/migration ─┘
@orbit/ui ── apps/web & apps/desktop
```

## Web & Cloud Separation

- `apps/web` serves marketing (`/`), documentation (`/doc/*`), authentication (`/login`, `/signup`), dashboard shell (`/app/*`), and versioned API endpoints (`/api/v1/*`) under `https://orbit.lostgit.com`.
- User repository builds, package installations, and interactive terminals will execute inside isolated workspace sandboxes (`services/*`), never inside Next.js route handlers.

## Rust & Desktop Boundaries

- Phases 01–04 execute cleanly in portable TypeScript so contributors can run `orbit` without compiling Rust.
- Phase 05 expands the Cargo workspace to 12 acyclic crates (`orbit-contracts` -> `orbit-platform` -> `orbit-filesystem` -> `orbit-scanner`/`orbit-storage`/`orbit-duplicates`, plus `orbit-indexer`/`orbit-runtime`/`orbit-watcher`, composed by `orbit-core`, `orbit-bridge`, standalone `orbit-engine`, and `apps/desktop/src-tauri`).
- TypeScript `@orbit/indexer` remains the authoritative SQLite owner for Phases 02–04 operational tables; `orbit-bridge` uses framed NDJSON over stdio (`4 MiB` cap, protocol `1.0.0`).
