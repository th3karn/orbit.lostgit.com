# Orbit Phase 03 Architecture — Safe Storage Recovery & Project Lifecycle

Phase 03 introduces strictly gated, journaled filesystem recovery on top of Phase 01 discovery (`@orbit/scanner`) and Phase 02 storage intelligence (`@orbit/storage`, `@orbit/duplicates`, `@orbit/indexer`, `@orbit/insights`).

## Package Responsibilities

- `@orbit/policies` — Protection rules (`full-project`, `dependencies`, `build-artifacts`, `directory`), critical root blocks (drive/OS/home/AppData/quarantine), maintenance policy defaults, and disabled-by-default scheduling foundation.
- `@orbit/recovery` — SQLite transaction journaling, fault-injection hooks (`FaultInjector`), same-volume atomic directory quarantine, conflict-safe restoration, symlink-non-following tree removal (`safeRemoveDirectoryTreeNoFollow`), crash reconciliation, and retention expiry alerts.
- `@orbit/cleanup` — Candidate classification (`Category A–F`), multi-step path containment (`validateCandidateContainment`), immutable dry-run planning with SHA-256 digests (`createCleanupPlan`), plan integrity & staleness checks, explicit confirmation validation, cross-process locking, and gated execution.
- `@orbit/lifecycle` — 17-state persistent lifecycle machine + filesystem reconciliation, restoration readiness analyzer, secret-free hibernation manifests (`@orbit/lifecycle`), locked package manager restoration adapters (`npm`, `pnpm`, Yarn Classic/Berry, `bun`), trusted `orbit dev` workflow, and bulk orchestration.
- `@orbit/filesystem` (`crates/orbit-filesystem`) — Rust containment helper boundary for native path ancestor verification (`verify_contained_target`).

## Execution Boundary Separation

```
Analysis (read-only: @orbit/scanner, @orbit/storage, @orbit/insights)
  -> Classification (@orbit/cleanup classifier)
  -> Planning (@orbit/cleanup planner — dry-run default)
  -> Authorization (@orbit/cleanup validator — exact planId + staleness checks)
  -> Journaled Execution (@orbit/cleanup executor + @orbit/recovery)
  -> Post-Mutation Validation & Lifecycle Update (@orbit/lifecycle)
```

Browser (`apps/web`) and Desktop (`apps/desktop`) renderers remain strictly isolated from Node.js `fs`/`path` deletion calls; only the local `@orbit/core` + `@orbit/cli` execution service mutates local project directories after verified user approval.
