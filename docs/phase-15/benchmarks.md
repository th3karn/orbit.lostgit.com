# Orbit Phase 15 — Storage & Performance Benchmarks

**Generated:** 2026-12-29  
**Platform:** Windows 11 x64 (`win32-x64 10.0.26300`), `node v26.7.0`, NTFS (same volume)  
**Raw evidence:** [evidence/storage-benchmark.json](evidence/storage-benchmark.json)  
**Script:** `benchmarks/phase15-storage-comparison.mjs` (`pnpm bench:storage`)

## Scope & Methodology

- **5 independent rotated repetitions** inside isolated `os.tmpdir()` directories (developer global npm/pnpm stores were never touched).
- **12 overlapping deterministic packages** (`shared-pkg-01`..`shared-pkg-12`) + **1 divergent v2 package** (`shared-pkg-12@2.0.0`) at S3.
- Measures **inode-deduplicated unique bytes** via `(dev, ino)` (`stat`). Physical cluster block allocation is reported as unavailable via Node.js alone on Windows (`doctor --json`: `physicalBlockAllocationAvailable: false`).
- **Important limitation:** This offline deterministic fixture proves hard-link vs distinct-copy mechanics without network variance; it is **not** a live npm-registry benchmark of full Next.js/MERN tarballs, and results must not be extrapolated directly to an entire 150 GB developer drive.

## Median Results (S0 → S4, 5 repetitions)

| Mode                   | Cold S1 (ms) | Warm S2 (ms) | Total Incremental at S2 (bytes) | Additional Project 2 (bytes) | Range (P2 bytes)    | S3 w/ v2 Change (bytes) | S4 Hibernated (bytes) | S4 Restored (bytes) |
| ---------------------- | -----------: | -----------: | ------------------------------: | ---------------------------: | ------------------- | ----------------------: | --------------------: | ------------------: |
| `npm-distinct-copy`    |     `148.39` |     `133.98` |                     `1,658,880` |                    `829,440` | `796,672 – 829,440` |             `2,498,857` |           `1,669,417` |         `2,498,857` |
| `pnpm-hardlink-store`  |     `144.99` |      `41.28` |                       `829,440` |                      **`0`** | `0 – 0`             |               `920,361` |             `920,361` |           `920,361` |
| `orbit-pnpm-delegated` |     `145.25` |      `38.39` |                       `829,440` |                      **`0`** | `0 – 0`             |               `920,361` |             `920,361` |           `920,361` |

## Comparisons

- **Total incremental S2 savings (`orbit-pnpm-delegated` vs `npm-distinct-copy`):** **`50%`**
- **Additional Project 2 savings (`orbit-pnpm-delegated` vs `npm-distinct-copy`):** **`100%`** (`0 B` vs `829,440 B` of unique file content; real-world projects still incur directory entry, lockfile, and version-divergence overhead)
- **Additional Project 2 savings (`orbit-pnpm-delegated` vs `pnpm-hardlink-store`):** **`null` (tie)** — Orbit delegates storage reuse to `pnpm`'s content-addressable hard-link store rather than inventing a competing store.

## Phase 12 Build Cache Benchmark Reference

From `docs/phase-12/status.md` (`win32-x64`, `27,019 B` artifact, isolated local fixture):

- Cold build (`MISS`): `67.78 ms`
- Clean Worker B cache restore (`HIT`, 5 runs): median `11.58 ms` (range `5.38 – 26 ms`)
