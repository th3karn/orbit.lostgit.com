# Storage Engine Design (`@orbit/storage`)

## Terminology

- **Logical Size (`logicalBytes`)**: Sum of `stat.size` across all regular files inside a target directory (`node_modules`, `.next`, `.turbo`, `.cache`, `.parcel-cache`, `.vite`, `coverage`, `dist`, `build`).
- **Unique Content Estimate (`uniqueContentEstimateBytes`)**: Sum of file sizes deduplicated by `(dev, ino)` filesystem identity within the scanned scope. Hard-linked files sharing an inode are counted once.
- **Allocated Physical Storage (`allocatedPhysicalBytes`)**: Actual disk blocks allocated by the filesystem (`blocks * 512` on POSIX). On Windows, Node.js/libuv sets `blocks` to `0` for regular files, so Orbit reports `null` (`unavailable`) instead of fabricating a figure.
- **Potentially Reclaimable Storage (`potentiallyReclaimableBytes`)**: Bytes belonging to files whose entire link count (`nlink`) is contained within the candidate directory. Files hard-linked to external global stores (`~/.pnpm-store`) remain referenced externally and contribute `0` reclaimable bytes for that directory alone.
- **Confirmed Recovered Storage (`confirmedRecoveredBytes` / `confirmedAttributableRecoveryBytes`)**: `null` / `0` during read-only scans and same-volume quarantine moves (since blocks remain allocated in quarantine). Permanent purge records `permanentlyPurgedLogicalBytes` alongside pre/post `fs.statfs` volume deltas, keeping `confirmedAttributableRecoveryBytes` explicitly `null` when background disk activity or hard links prevent extent attribution.

## Byte Formatting

Orbit formats sizes using IEC binary multiples (`B`, `KiB`, `MiB`, `GiB`, `TiB`; base `1024`).
