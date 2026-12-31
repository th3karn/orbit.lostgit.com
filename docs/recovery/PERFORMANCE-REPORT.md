# Orbit Performance & Measurement Report

All measurements below were collected **directly on this host** — zero invented benchmarks or extrapolated savings claims.

## 1. Measurement Environment

- **OS:** Windows `10.0.26300` (`win32`, `x64`)
- **CPU:** `11th Gen Intel(R) Core(TM) i3-1115G4 @ 3.00GHz` (`4` logical cores)
- **RAM:** `7.65 GiB`
- **Node.js:** `v26.7.0`
- **pnpm:** `12.31.0`
- **Rust:** `1.94.1` (workspace compilation blocked by `cargo-platform@0.3.5` MSRV `1.97` + missing MSVC `link.exe`)

## 2. Measured Results

| Metric                                                                      | Measured Value                                                     | Notes                                                                             |
| --------------------------------------------------------------------------- | ------------------------------------------------------------------ | --------------------------------------------------------------------------------- |
| CLI startup (`node apps/cli/dist/bin.js --version`, 5 runs)                 | Avg **`1420.0 ms`** (min `859.9 ms`, max `2900.6 ms`)              | Honest baseline; single-file ESM graph load is a clear future optimization target |
| Cloudflare Worker output (`apps/web/.cloudflare/output/v1/workers/default`) | **`14.49 MB`** (`810` files, uncompressed)                         | Includes static assets + server bundle                                            |
| Cloudflare Worker `bundle/` subdir                                          | **`13.15 MB`** (`760` files, uncompressed)                         | Uncompressed on-disk total; gzipped runtime upload size reported by `cf deploy`   |
| Desktop frontend Vite bundle (`apps/desktop/dist`)                          | `820.82 kB` JS (`239.53 kB` gzip), `33.74 kB` CSS (`6.44 kB` gzip) | Warning: JS chunk > `500 kB` after minification (code-splitting opportunity)      |
| Integration suite (`pnpm test:integration`, 7 files / 16 tests)             | `16.34 s`–`25.77 s`                                                | Includes real `npm -> pnpm` local-registry hard-link sharing & rollback test      |
| Web E2E (`pnpm test:web:e2e`, 12 Playwright tests)                          | `54.0 s`                                                           | Single worker; covers 176-route app including 7 responsive viewports              |

## 3. Not Measured / Pending Hardware & Infrastructure

- **Large-scale (100-project) scan, duplicate detection, memory, and restoration benchmarks:** Not re-executed during recovery (requires clean large fixture & upgraded native Rust engine).
- **Live `orbit.lostgit.com` edge latency & TTFB:** Not probed from this host.
- **Native Rust scanner vs TypeScript scanner comparison:** Blocked locally by `rustc 1.94.1` / missing MSVC `link.exe`.
- **Storage savings claim policy:** Orbit never guarantees universal storage reduction; actual physical savings depend on dependency overlap, lockfile versions, hard-link/CoW filesystem support, and shared store size.
