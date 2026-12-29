# Transaction Journal & Crash Reconciliation

Every Phase 03 filesystem mutation records durable pre-state and step progression in SQLite tables `operation_journals` and `operation_steps`.

## Journal States

`PLANNED` -> `AUTHORIZED` -> `PREPARING` -> `PREPARED` -> `EXECUTING` -> `MOVED` -> `VERIFYING` -> `COMMITTED` (or `PURGING` -> `PURGED`, `ROLLING_BACK` -> `ROLLED_BACK`, `FAILED`, `INTERRUPTED`, `RECOVERY_REQUIRED`).

## Startup Reconciliation

`reconcileInterruptedOperations` inspects any non-terminal journal rows (`PREPARING`, `PREPARED`, `EXECUTING`, `MOVED`, `VERIFYING`, `PURGING`, `ROLLING_BACK`):

- Checks live `readFilesystemIdentity(sourcePath)` and `destinationPath` without mutating unknown files.
- If a quarantine `rename` succeeded before DB commit (`!source && destination`), promotes status to `RECOVERY_REQUIRED` with `recoveryAvailable: true` so the moved payload stays recoverable.
- Re-running reconciliation is idempotent across repeated invocations.
