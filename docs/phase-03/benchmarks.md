# Phase 03 Synthetic Benchmarks

All benchmarks execute exclusively against disposable synthetic fixtures created inside `os.tmpdir()` with isolated `ORBIT_DATA_DIR`, `ORBIT_QUARANTINE_DIR`, and SQLite index paths, cleaning up unconditionally in `finally`. Numbers below reflect only those synthetic fixtures on this Windows workstation and must not be interpreted as guarantees for real developer projects.

## Environment

- Platform: Windows (`win32`)
- Runner: `benchmarks/run.mjs` (`--suite cleanup`, `--suite hibernation`)

## Measured Results

### Cleanup Suite (`10` synthetic projects, `10` candidates)

```json
{
  "suite": "cleanup",
  "projects": 10,
  "candidates": 10,
  "planMs": 86.21,
  "quarantineExecuteMs": 92.34,
  "totalQuarantinedBytes": "82240",
  "confirmedPhysicalRecoveryBytes": null
}
```

### Hibernation Suite (`project-0000`, `STANDARD` mode, quarantine move + restore)

```json
{
  "suite": "hibernation",
  "project": "project-0000",
  "sleepPlanMs": 48.55,
  "sleepQuarantineMs": 169.69,
  "quarantineRestoreMs": 21.02,
  "quarantinedEntries": 1
}
```

## Notes

- Same-volume atomic quarantine (`fs.rename`) reports `confirmedPhysicalRecoveryBytes: null` because moved directories remain on disk until explicitly purged.
- Reinstallation timing against live npm/pnpm/Yarn/Bun registries depends on network and local store caches and is excluded from offline synthetic benchmarks.
