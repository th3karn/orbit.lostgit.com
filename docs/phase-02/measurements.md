# Seven Precision Storage Measurements

Implemented in `@orbit/types` (`packages/types/src/phase2.ts`) and `@orbit/storage` (`packages/storage/src/measurements/seven-measurements.ts`).

| #   | Field (`SevenMeasurementsReport`)  | Meaning                                                     | Serialization    | Phase 02 Default Behavior                                                         |
| --- | ---------------------------------- | ----------------------------------------------------------- | ---------------- | --------------------------------------------------------------------------------- |
| 01  | `logicalStorage`                   | Sum of file byte lengths in scanned targets                 | Base-10 string   | `exact` (or `partial` on read errors, `unavailable` on `--no-size`)               |
| 02  | `uniqueIdentityStorage`            | Byte lengths summed once per unique `(volumeId, fileId)`    | Base-10 string   | `filesystem-reported` when all scanned filesystems expose non-zero file IDs       |
| 03  | `allocatedStorage`                 | Filesystem-reported block allocation                        | String or `null` | `filesystem-reported` on POSIX (`blocks * 512`); `unavailable` in Node on Windows |
| 04  | `sharedIdentityStorage`            | Bytes referenced across hard-linked entries / global stores | Base-10 string   | Computed from `FileIdentityTracker` with external-link uncertainty annotations    |
| 05  | `duplicateContentStorage`          | Redundant byte-identical content on distinct file IDs       | Base-10 string   | `estimated` (`quick`), `filesystem-reported` (`standard`), or `exact` (`deep`)    |
| 06  | `estimatedOptimizationOpportunity` | Overlap-adjusted reduction estimate                         | Base-10 string   | Capped across per-project dependency/cache/build budgets to prevent double counts |
| 07  | `confirmedRecoveredStorage`        | Verified reclaimed bytes after executed cleanup             | `null`           | Explicitly `"unavailable"` (`null`) in Phase 02 since zero files are ever deleted |
