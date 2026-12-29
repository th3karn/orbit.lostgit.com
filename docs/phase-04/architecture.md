# Phase 04 Shared Dependency Engine Architecture

Phase 04 extends Orbit with three dedicated workspace packages reusing Phase 03's locking, quarantine, journal, and authorization layers without duplication:

- `@orbit/dependencies` (extended) — Trusted executable resolution (`shell: false`), capability matrix, credential redaction, `yaml`-backed `NormalizedDependencyGraph` parsing & semantic diffing, and evidence-backed `npm -> pnpm` compatibility assessment.
- `@orbit/shared-store` — Volume capability probing (strictly inside disposable Orbit probe dirs), `pnpm store path` / `pnpm store status` discovery, multi-volume project-to-store association, and `measureDependencySharing`.
- `@orbit/installer` — Manager-preserving installation planning/execution, `add`/`remove`/`update`/`outdated`/`why` command builders with strict `validatePackageSpec`, and `OfflineReadinessService`.
- `@orbit/migration` — Immutable SHA-256 digested migration plans, isolated staging (`pnpm import` + graph diff + frozen install), journaled execution reusing Phase 03 quarantine & locks, edit-conflict-safe rollback, and bulk planning.
- `@orbit/indexer` (schema v3) — Adds 11 Phase 04 SQLite tables while preserving v1/v2 data compatibility.
