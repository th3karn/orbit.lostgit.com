# Phase 02 Benchmark Measurements

All benchmarks run inside isolated `os.tmpdir()` synthetic fixture directories cleaned up immediately in `finally` blocks (`benchmarks/run.mjs`).

## Environment

- Platform: `win32` (`x64`, 4 logical CPUs)
- Runtime: Node.js `v26.7.0`

## Recorded Measurements (Current Suite Run)

| Command / Suite                                   | Scenario / Fixture                                                                     | Observed Metrics                                                                                                                                  |
| ------------------------------------------------- | -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm benchmark:storage`                          | 20 projects sharing hard-linked `64 KiB` store blob (`pnpm-lock.yaml`)                 | Cold `276.48 ms` · Incremental warm `186.12 ms` · `21` unique identities · `1` hard-linked identity · `20` index hits on warm run                 |
| `pnpm benchmark:duplicates`                       | 20 synthetic projects with identical `8 KiB` dependency files and distinct cache files | Quick `148.50 ms` (`3` size groups) · Standard `134.16 ms` (`60` files hashed) · Deep `162.89 ms` (`2` byte-verified groups, `40` files verified) |
| `pnpm benchmark:incremental`                      | 20 projects (`60` files total), cold index miss vs warm SQLite hit                     | Cold `265.12 ms` (`60` index misses) · Incremental warm `134.04 ms` (`60` index hits)                                                             |
| `node ./benchmarks/run.mjs --scenario 50`         | 50 mixed Next.js / Express projects (`150` files / `150` dirs)                         | Cold `226.06 ms` · Warm `144.49 ms` · RSS delta `9,105,408` bytes · `0` errors                                                                    |
| `node ./benchmarks/run.mjs --scenario workspaces` | 26-package pnpm monorepo fixture (`25` subpackages)                                    | Cold `118.18 ms` · Warm `76.54 ms` · RSS delta `9,527,296` bytes · `0` errors                                                                     |

_Methodology note_: Timing values vary with host antivirus I/O filtering and CPU scheduling; synthetic fixtures intentionally use small files to measure traversal, SQLite lookup, and verification overhead without mutating developer directories.
