# Recovery Center & Explicit Permanent Purge

The Orbit Recovery Center (`orbit recovery ...` and Desktop Recovery view) tracks quarantined directories independently from permanently purged artifacts.

## Commands

- `orbit recovery list [--json]` — Lists active quarantine entries and total quarantined bytes.
- `orbit recovery inspect <id> [--json]` — Displays original target, payload path, identity, and expiry date.
- `orbit recovery restore <id> [--json]` — Atomically restores quarantined payload when original path is free.
- `orbit recovery purge <id> --confirm-purge <id> [--json]` — Permanently deletes quarantined payload via `safeRemoveDirectoryTreeNoFollow`.

## Retention Reminders

`evaluateQuarantineRetentionReminders` highlights expired or soon-expiring (`<= 3` days) quarantine entries. Orbit never runs unconfirmed automatic background purges on expiring quarantine entries.
