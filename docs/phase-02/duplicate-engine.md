# Staged Duplicate Detection Pipeline

Implemented in `packages/duplicates/src/`.

## File Pipeline Stages (`analyzeDuplicateFiles`)

1. **Candidate Discovery (`candidates/discover.ts`)**: Enumerates regular non-symlink files across dependency (`node_modules`), cache (`.next`, `.turbo`, `.cache`, `.parcel-cache`, `.vite`, `coverage`), and build (`dist`, `build`) categories. Excludes `.env*`, credential/key files, and project source files unless `--include-source` is opted in.
2. **Identity Filtering**: Removes repeated `(volumeId, fileId)` observations first so pnpm hard links are never counted as duplicate waste.
3. **Zero-Length & Size Grouping**: Skips `0`-byte files and unique-size files cleanly.
4. **Pre-Filter Sampling (`hashing/stream-hash.ts`)**: For files `>= 32 KiB`, samples 4 KiB windows at head/middle/tail; rejects clear mismatches quickly without falsely confirming equality.
5. **Streaming SHA-256 (`hashing/stream-hash.ts`)**: Bounded file-handle concurrency (`hashingConcurrency`), optional incremental SQLite hash reuse, and pre/post `lstat` file-stability checks.
6. **Streaming Byte Verification (`verification/verify.ts`)**: In `--mode deep`, compares candidates byte-for-byte in chunks before marking groups `"byte-verified"`.
7. **Aggregation (`grouping/pipeline.ts`)**: Emits `DuplicateFilesReport` with `size-candidate`, `hash-matched`, or `byte-verified` levels.

## Package Pipeline (`packages/analyzer.ts`)

- Supports `npm-flat`, `npm-nested`, `pnpm-virtual-store` (`node_modules/.pnpm`), `yarn-node-modules`, and `bun-node-modules`.
- Detects Yarn Plug'n'Play (`.pnp.cjs`, `.pnp.js`, `.pnp.loader.mjs`) safely in `unsupportedLayouts` **without executing scripts**.
- Computes non-nested package content fingerprints and flags content mismatches (`hasContentMismatch: true`, `estimatedRedundantLogicalBytes: "0"`), native binaries, and shared hard-linked identities.
