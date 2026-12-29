# Same-Volume Atomic Quarantine

Orbit defaults to same-volume atomic directory quarantine (`quarantineDirectoryEntry` in `@orbit/recovery`).

## Design Rules

1. **Same-Volume Verification**: Compares `volumeId` of the source parent against the existing ancestor of the configured quarantine root (`ORBIT_QUARANTINE_DIR` or AppData `Orbit/quarantine`).
2. **Refusal Instead of Unsafe Fallback**: When same-volume verification fails or an ancestor contains a symbolic link/junction, Orbit throws `UNSUPPORTED_PLATFORM` (`exitCode = 11`) rather than silently copying and deleting across drives or permanently deleting files.
3. **Bounded Transient Retry**: Retries atomic `fs.rename` up to 3 times (`0ms`, `80ms`, `180ms`) on transient Windows `EBUSY` / `EACCES` / `EPERM` errors without masking permanent failures.
4. **Conflict-Safe Restoration**: `restoreQuarantineEntry` checks containment within `originalRootPath`, refuses symlinks, verifies payload identity, and refuses to overwrite any existing directory at `originalTargetPath`.
5. **Physical Space Honesty**: While held in same-volume quarantine, underlying disk blocks remain allocated (`quarantinedBytes > 0`, `permanentlyPurgedLogicalBytes = 0`, `confirmedAttributableRecoveryBytes = null`).
