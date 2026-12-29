# Project Lifecycle State Machine

Projects tracked by Orbit transition through 17 persistent states in SQLite (`project_lifecycle` table, schema v2), stored independently of project protection rules (`project_protections`).

## Supported States

`DISCOVERED`, `UNMANAGED`, `ACTIVE`, `ANALYZING`, `READY_FOR_HIBERNATION`, `HIBERNATION_PLANNED`, `HIBERNATING`, `HIBERNATED`, `RESTORE_REQUIRED`, `RESTORING`, `VALIDATING`, `ACTIVE_WITH_WARNINGS`, `PARTIALLY_HIBERNATED`, `PARTIALLY_RESTORED`, `RECOVERY_REQUIRED`, `FAILED`, `UNKNOWN`.

## Invariants

1. Missing `node_modules` alone does not promote a project to `HIBERNATED`; Orbit requires recorded evidence (`lastHibernatedAt` or persisted hibernation manifest). Without hibernation evidence, missing `node_modules` resolves to `RESTORE_REQUIRED` or `UNMANAGED`.
2. Reappearance of `node_modules` does not unconditionally erase recovery warnings without filesystem validation (`VALIDATING -> ACTIVE` or `ACTIVE_WITH_WARNINGS`).
3. Illegal direct jumps (such as `ACTIVE -> HIBERNATED` bypassing `HIBERNATING` and verification) are rejected by `isValidLifecycleTransition` and `transitionProjectLifecycle`.
4. Every state change records transition reason, evidence array, and optional operation identifier.
