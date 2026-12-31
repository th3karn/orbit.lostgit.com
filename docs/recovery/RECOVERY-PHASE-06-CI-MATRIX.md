# Recovery Phase 06 — Cross-Platform CI Matrix

## Baseline GitHub Actions (`51e3374`)

| Job                                          | Platform         | Baseline Status                                 | Run URL                             |
| -------------------------------------------- | ---------------- | ----------------------------------------------- | ----------------------------------- |
| Validate Cloudflare Workers Build (`vinext`) | `ubuntu-latest`  | **PASS**                                        | `runs/52961989368`                  |
| Format, Lint, Typecheck & Build              | `ubuntu-latest`  | **PASS**                                        | `runs/52961989110`                  |
| Playwright Browser & Responsive Verification | `ubuntu-latest`  | **PASS**                                        | `runs/52961989110`                  |
| Rust Fmt, Check, Clippy & Test               | `windows-latest` | **PASS**                                        | `runs/52961989110`                  |
| Rust Fmt, Check, Clippy & Test               | `ubuntu-latest`  | **PASS**                                        | `runs/52961989110`                  |
| Rust Fmt, Check, Clippy & Test               | `macos-latest`   | **PASS**                                        | `runs/52961989110`                  |
| Unit & Integration Tests                     | `windows-latest` | **PASS**                                        | `runs/52961989110`                  |
| Unit & Integration Tests                     | `ubuntu-latest`  | **PASS**                                        | `runs/52961989110`                  |
| Unit & Integration Tests                     | `macos-latest`   | **FAIL** (`phase4-real-pnpm-migration.test.ts`) | `runs/52961989110/job/163976811851` |

## Local Verification (`fix/recovery-phase-06-ci-deployment`, Windows `10.0.26300` x64, Node `v26.7.0`, pnpm `12.31.0`)

| Test / Command                                | Platform    | Exit Code | Status      | Evidence                                                                                            |
| --------------------------------------------- | ----------- | --------- | ----------- | --------------------------------------------------------------------------------------------------- |
| `pnpm --filter @orbit/shared-store build`     | `win32 x64` | `0`       | **PASS**    | ESM + DTS built                                                                                     |
| `pnpm --filter @orbit/shared-store lint`      | `win32 x64` | `0`       | **PASS**    | ESLint clean                                                                                        |
| `pnpm --filter @orbit/shared-store typecheck` | `win32 x64` | `0`       | **PASS**    | Strict `tsc --noEmit`                                                                               |
| `pnpm --filter @orbit/shared-store test`      | `win32 x64` | `0`       | **PASS**    | `3/3` passed                                                                                        |
| `pnpm test:integration`                       | `win32 x64` | `0`       | **PASS**    | `7/7` files (`16/16` tests incl. Scenarios 1, 2, 3)                                                 |
| `pnpm check:github`                           | `win32 x64` | `0`       | **PASS**    | `14/14` tests + builds/typecheck                                                                    |
| `pnpm lint:web` & `pnpm typecheck:web`        | `win32 x64` | `0`       | **PASS**    | Clean after clearing stale `.next/types`                                                            |
| `pnpm test:web:unit`                          | `win32 x64` | `0`       | **PASS**    | `3/3` passed                                                                                        |
| `pnpm build:web`                              | `win32 x64` | `0`       | **PASS**    | Next.js `16.5.3` Turbopack (`176` routes)                                                           |
| `pnpm test:web:e2e`                           | `win32 x64` | `0`       | **PASS**    | `12/12` Playwright tests                                                                            |
| `pnpm run cf:build`                           | `win32 x64` | `0`       | **PASS**    | Clean `vinext` Cloudflare bundle                                                                    |
| `pnpm format:check`                           | `win32 x64` | `0`       | **PASS**    | Prettier clean                                                                                      |
| `cargo fmt --all --check`                     | `win32 x64` | `0`       | **PASS**    | Formatting clean                                                                                    |
| `cargo check` / `clippy` / `test` (local)     | `win32 x64` | `101`     | **BLOCKED** | Local `rustc 1.94.1` < `1.97` + missing MSVC `link.exe` (verified green on CI runners at `51e3374`) |

## Workflow Hardening Added

- Added `concurrency:` group (`cancel-in-progress` only for non-`main` refs).
- Added required **`ci-gate`** summary job (`needs: [quality, unit-and-integration, browser-e2e, rust-checks]`, `if: always()`) that fails if any mandatory job fails, is cancelled, or is skipped.
- **Recommended Owner Action:** Configure GitHub branch protection on `main` to require `Required CI Gate` and `Validate Cloudflare Workers Build (vinext)`.
