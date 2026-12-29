# Mutation Authorization & Execution Locks

Orbit forbids generic auto-approval (`--yes` / `--force`) for filesystem mutations:

1. Interactive TTY execution requires typing the exact `planId`.
2. Non-interactive CLI / automated calls must supply `--confirm <planId>` matching `plan.planId` exactly (exit code `10` on mismatch).
3. Plans configured for irreversible deletion (`permanent-delete`) or explicit quarantine purging require separate irreversible confirmation (`--ack-permanent` or `--confirm-purge <id>`).
4. Workspace root hibernation affecting detected workspace members requires explicit `--ack-workspace` confirmation.
5. `Phase3Repository.tryAcquireLocks` coordinates deterministic cross-process project and target-path locks inside SQLite (`operation_locks`); conflicting active locks abort with exit code `15`.
