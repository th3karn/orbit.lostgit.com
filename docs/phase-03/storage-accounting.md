# Phase 03 Storage Recovery Accounting

Every executed quarantine or permanent purge saves a structured `StorageRecoveryMeasurement` record (`storage_recovery_measurements`):

- `projectLogicalBytesRemoved`: Sum of logical bytes removed from the target project tree.
- `quarantinedBytes`: Logical bytes moved into same-volume quarantine (disk blocks remain allocated; not freed).
- `permanentlyPurgedLogicalBytes`: Logical bytes permanently deleted without quarantine.
- `observedVolumeFreeSpaceBeforeBytes` / `observedVolumeFreeSpaceAfterBytes` / `observedVolumeFreeSpaceDeltaBytes`: Measured around the operation via `fs.statfs`.
- `confirmedAttributableRecoveryBytes`: Currently `null` with explicit limitations because OS background writes, hard links, sparse files, or CoW clones prevent attributing whole-volume free-space changes solely to Orbit without native extent inspection.
