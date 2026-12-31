# Recovery Phase 08 — Storage & Performance Benchmarks

**Date:** 2026-12-31  
**Source Evidence:** [`docs/phase-15/evidence/storage-benchmark.json`](file:///c:/Users/HP%20OC/Desktop/orbit.lostgit.com/docs/phase-15/evidence/storage-benchmark.json)  
**Reproduction Command:** `pnpm bench:storage` (`node ./benchmarks/phase15-storage-comparison.mjs`)  
**Gate 08-F Verdict:** `CONDITIONAL` (offline synthetic fixture benchmark reproducible; **live multi-framework registry benchmark still required** before publishing real-world Next.js/MERN GB savings claims)

## 1. Environment & Methodology

- **Platform:** `win32-x64` (`10.0.26300`, NTFS)
- **Node.js:** `v26.7.0`
- **Repetitions:** `5` rotated repetitions (mode order rotated per rep to reduce ordering bias)
- **Fixture Scope:** Deterministic offline synthetic fixture inside isolated `os.tmpdir()` directories (`12` overlapping packages + `1` divergent `v2` package). **Does NOT hit the live npm registry and does NOT measure physical NTFS cluster rounding.**
- **Metric:** Exact logical bytes vs `(dev, ino)` deduplicated unique bytes (never equates summed logical `node_modules` size with physical disk usage).

## 2. Measured Results (Median of 5 Rotated Runs)

| Mode                   | Cold Install (ms) | Warm Install (ms) | S2 Total Incremental (B) |       Additional Project 2 (B) | S3 (with v2 pkg) (B) | S4 Hibernated (B) | S4 Restored (B) |
| ---------------------- | ----------------: | ----------------: | -----------------------: | -----------------------------: | -------------------: | ----------------: | --------------: |
| `npm-distinct-copy`    |          `101.72` |          `120.36` |              `1,658,880` | `829,440` (`[829440, 829440]`) |          `2,498,857` |       `1,669,417` |     `2,498,857` |
| `pnpm-hardlink-store`  |          `135.68` |           `34.70` |                `829,440` |             **`0`** (`[0, 0]`) |            `920,361` |         `920,361` |       `920,361` |
| `orbit-pnpm-delegated` |          `117.78` |           `29.01` |                `829,440` |             **`0`** (`[0, 0]`) |            `920,361` |         `920,361` |       `920,361` |

## 3. Honest Findings & Limitations

- **Orbit vs distinct-copy `npm` fixture:** `50%` less total incremental S2 bytes across 2 identical projects (`829,440 B` vs `1,658,880 B`) and **`100%` reduction in additional unique file-identity bytes** for Project 2 (`0 B` vs `829,440 B`).
- **Orbit vs `pnpm` itself:** **`0%` additional unique-byte savings (`null`)**, because Orbit delegates content-addressable hard-linking directly to `pnpm`. Orbit's distinct value over standalone `pnpm` is **project discovery, logical vs inode-unique storage reporting, duplicate analysis, safe hibernation/restoration, and journaled `npm -> pnpm` migration/rollback**.
- **Cold install:** Distinct copy was slightly faster on synthetic cold writes (`101.72 ms` vs `117.78 ms` / `135.68 ms`), while hard-linked warm installs were ~4x faster (`29.01 ms` / `34.70 ms` vs `120.36 ms`).
- **Neighbor safety (S4):** Removing Project 1 `node_modules` left Project 2 completely intact across all 5 repetitions.
- **Not yet benchmarked:** Live registry installs for Express, MERN, React, Next.js, TypeScript, and pnpm monorepos, physical cluster-allocated bytes, peak RSS memory, macOS APFS `clonefile` physical blocks, and Linux `ext4` runs. **Do not advertise specific GB savings (e.g., "saves 119.2 GB") as verified benchmarks.**
