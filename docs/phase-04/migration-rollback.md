# Migration Rollback Engine

Before applying changes, `executeAuthorizedMigration` saves SHA-256 verified backups of `package.json`, npm lockfiles, and `.npmrc` under `ORBIT_DATA_DIR/migration-backups/<migrationId>` and quarantines original `node_modules` atomically on the same volume via Phase 03 recovery.

`rollbackMigration`:

- Detects post-migration edits and returns `ROLLBACK_BLOCKED` rather than overwriting developer changes.
- Quarantines the new pnpm `node_modules` safely without touching shared store files used by other projects.
- Restores original files and quarantined `node_modules`, reporting `EXACT_DEPENDENCY_RECOVERY_AVAILABLE`, `CONFIGURATION_RECOVERY_AVAILABLE`, or `LOCKED_REINSTALL_REQUIRED`.
