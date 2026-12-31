# Orbit Production Recovery — Phase 01 Report

**Repository:** `https://github.com/th3karn/orbit.lostgit.com`  
**Base Commit:** `2bab069` (`SQL data updated`)  
**Phase:** Production Recovery Phase 01 — Repository Integrity, Migration Organization & Cross-Platform CI Repair  
**Decision:** **BLOCKED (awaiting remote GitHub Actions verification & Rust toolchain upgrade)**

All in-scope local repository repairs and JavaScript/TypeScript/Playwright/Cloudflare validations succeeded (with the `.next/types` caveat documented below). However, per the Phase 01 exit gate, overall completion requires **all required Windows, Linux, and macOS GitHub Actions jobs** to complete successfully after pushing, and local Rust checks are blocked by host toolchain prerequisites.

---

## 1. Original Failures & Root Causes

| #   | Failure                                                                                 | Root Cause                                                                                                                                                                                                                               | Resolution                                                                                                                                                                |
| --- | --------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `supabase/migrations/Orbit-Complete-Database-0001-0014.sql` inside migrations directory | Combined setup SQL (158,104 bytes) was committed inside `supabase/migrations/` in `2bab069`, duplicating `0001`–`0014` and breaking strict migration ordering.                                                                           | Moved via `git mv` to [supabase/setup/Orbit-Complete-Database-0001-0014.sql](../../supabase/setup/Orbit-Complete-Database-0001-0014.sql).                                 |
| 2   | `packages/auth/tests/auth-rbac-and-sql.test.ts` failing on Windows & Linux CI           | Hardcoded list expected only `0001`–`0012` instead of `0001`–`0014`, and saw the non-numbered combined SQL file. Additionally, its `SECURITY DEFINER` check split raw SQL text without stripping comments.                               | Updated to validate exact ordered `0001`–`0014` migrations, added nested-comment-safe SQL stripping and header parsing, and added regression assertions.                  |
| 3   | `tests/integration/migrations-static-audit.test.ts` raw-text scanning                   | Matched `SECURITY DEFINER`, `DROP TABLE`, and `TRUNCATE` across comments and missed named dollar-quoted function tags (`$tag$`).                                                                                                         | Upgraded to strip `--` and nested `/* ... */` comments while preserving string/dollar-quoted literals, verify contiguous numbering, and assert combined SQL location.     |
| 4   | `pnpm typecheck` exited `2` after a prior `pnpm run cf:build`                           | `vinext` (`vite build`) writes a minimal `apps/web/.next/types/routes.d.ts` that leaves Next.js's stale `validator.ts` missing `AppRoutes`, `LayoutRoutes`, `ParamMap`, and `AppRouteHandlerRoutes` (`TS2305`). Not a source-code error. | Reproduced cleanly (`AFTER_CF_BUILD_TSC_EXIT=1`, `CLEAN_TYPES_TSC_EXIT=0` after removing `apps/web/.next/types`). CI avoids this by running `typecheck:web` before build. |
| 5   | Local Rust `cargo check` / `clippy` / `test` exited `101`                               | Two local host blockers: `rustc 1.94.1` is older than `cargo-platform@0.3.5` (requires `rustc 1.97`), and MSVC `link.exe` is not installed on this Windows host.                                                                         | Reported honestly as host limitation; `cargo fmt --all --check` exited `0`. Must be verified on GitHub Actions `rust-checks` matrix (`ubuntu`, `windows`, `macos`).       |

---

## 2. Files Changed

- **Moved:** `supabase/migrations/Orbit-Complete-Database-0001-0014.sql` → [supabase/setup/Orbit-Complete-Database-0001-0014.sql](../../supabase/setup/Orbit-Complete-Database-0001-0014.sql)
- **Modified:**
  - [packages/auth/tests/auth-rbac-and-sql.test.ts](../../packages/auth/tests/auth-rbac-and-sql.test.ts) — Exact `0001`–`0014` ordering, executable SQL comment stripper, dollar-tag-aware `SECURITY DEFINER` parser, duplicate/gap/non-numbered regression test.
  - [tests/integration/migrations-static-audit.test.ts](../../tests/integration/migrations-static-audit.test.ts) — Same executable SQL comment stripper, exact 14-file contiguous check, verifies combined SQL lives under `supabase/setup/` (absent from `migrations/`), regression test for comments/duplicates/unnumbered files/gaps.
- **Created:**
  - [docs/recovery/PHASE-01-REPORT.md](PHASE-01-REPORT.md) (this report)

All fourteen numbered migrations (`0001`–`0014`) remain untouched inside `supabase/migrations/`.

---

## 3. Regression Tests Added

1. `packages/auth/tests/auth-rbac-and-sql.test.ts` — `"distinguishes SQL comments from executable SQL and catches duplicate/unnumbered migrations"`
   - Ignores `SECURITY DEFINER` inside `--` and nested `/* /* ... */ */` comments.
   - Detects an executable `SECURITY DEFINER` function missing `set search_path = ''`.
   - Rejects non-numbered filenames (`Orbit-Complete-Database-0001-0014.sql`), duplicate version prefixes (`0001_a.sql`, `0001_dup.sql`), and version gaps (`0001_a.sql`, `0003_gap.sql`).
2. `tests/integration/migrations-static-audit.test.ts` — `"ignores SQL comments while still rejecting missing search_path, duplicates, and non-numbered files"`
   - Confirms `supabase/migrations/` holds exactly `14` contiguous numbered files (`0001`–`0014`).
   - Confirms `Orbit-Complete-Database-0001-0014.sql` does NOT exist in `supabase/migrations/` and DOES exist in `supabase/setup/`.
   - Validates named dollar tags (`$fn$`), comment exclusion for `DROP TABLE` / `TRUNCATE`, duplicate detection, and gap detection.

---

## 4. Filesystem Safety Audit (Task #9)

Inspected cross-platform safety across `packages/cleanup/src/validation/containment.ts`, `packages/recovery/src/rollback/restore.ts`, `packages/storage/src/`, `packages/policies/src/`, and `packages/dependencies/src/execution/trusted-exec.ts`:

- **Symlinks & Windows junctions:** `readFilesystemIdentity` and iterative post-order removal (`safeRemoveDirectoryTreeNoFollow`) use `fs.lstat()` and unlink symlinks/junctions without recursing into target directories.
- **Case sensitivity & path normalization:** Containment checks apply `normalizePathKey()` on canonicalized roots and targets, rejecting absolute paths, NUL bytes, `.`/`..` traversal, and critical system/user roots.
- **Trusted executable discovery:** `trusted-exec.ts` filters `PATH` to absolute paths (`path.isAbsolute`), rejects `/node_modules/.bin`, supports `pnpm.mjs` (`pnpm 12`), and honors `AbortSignal` cancellation.

---

## 5. Validation Command Results (Executed Individually)

| Command                                                   | Exit Code | Outcome | Notes                                                                                       |
| --------------------------------------------------------- | --------- | ------- | ------------------------------------------------------------------------------------------- |
| `pnpm install --frozen-lockfile`                          | `0`       | PASS    | Lockfile up to date, supply-chain policies passed                                           |
| `pnpm format:check`                                       | `0`       | PASS    | All matched files use Prettier style                                                        |
| `pnpm lint`                                               | `0`       | PASS    | `74/74` Turborepo tasks                                                                     |
| `pnpm typecheck`                                          | `2`       | FAIL\*  | `73/74` passed; stale `apps/web/.next/types/validator.ts` (`TS2305`) after prior `cf:build` |
| `pnpm typecheck:web` (after removing stale `.next/types`) | `0`       | PASS    | Clean `tsc --noEmit` with zero source errors                                                |
| `pnpm test:unit`                                          | `0`       | PASS    | `62/62` Turborepo tasks (`@orbit/auth` `11/11`, `@orbit/github` `11/11`, etc.)              |
| `pnpm test:integration`                                   | `0`       | PASS    | `7/7` test files, `16/16` tests (including `migrations-static-audit.test.ts`)               |
| `pnpm build:cli`                                          | `0`       | PASS    | Clean ESM + DTS build                                                                       |
| `pnpm build:web`                                          | `0`       | PASS    | Next.js `16.5.3` Turbopack (`176` routes)                                                   |
| `pnpm build:desktop:frontend`                             | `0`       | PASS    | Clean Vite production bundle                                                                |
| `pnpm test:web:e2e`                                       | `0`       | PASS    | `12/12` Playwright tests passed                                                             |
| `pnpm run cf:build`                                       | `0`       | PASS    | Clean `vinext` Cloudflare Workers bundle                                                    |
| `cargo fmt --all --check`                                 | `0`       | PASS    | Clean formatting                                                                            |
| `cargo check --workspace`                                 | `101`     | BLOCKED | Host `rustc 1.94.1` < `cargo-platform@0.3.5` MSRV `1.97` (plus missing MSVC `link.exe`)     |
| `cargo clippy --workspace --all-targets -- -D warnings`   | `101`     | BLOCKED | Same host Rust MSRV / linker limitation                                                     |
| `cargo test --workspace`                                  | `101`     | BLOCKED | Same host Rust MSRV / linker limitation                                                     |

\*Re-verified `AFTER_CF_BUILD_TSC_EXIT=1` directly after `cf:build`, and `CLEAN_TYPES_TSC_EXIT=0` after removing generated `apps/web/.next/types`.

---

## 6. GitHub Actions Verification

- `gh` CLI is **not installed** on this host, and no code was pushed automatically.
- **Required next step to pass the Phase 01 exit gate:** Commit and push these changes to `main`, then verify that all GitHub Actions jobs (`quality`, `unit-and-integration` on `ubuntu-latest`/`windows-latest`/`macos-latest`, `browser-e2e`, `rust-checks` on `ubuntu-latest`/`windows-latest`/`macos-latest`, and `cloudflare-validation`) complete green.

---

## 7. Remaining Blockers

1. **Remote CI confirmation pending:** Windows, Linux, and macOS CI jobs must be triggered via `git push` and confirmed green.
2. **Local Rust host toolchain:** Upgrade local `rustc` to `>= 1.97` and install Visual Studio C++ Build Tools (`link.exe`) if local Windows Rust builds are desired.
3. **Live database verification (outside Phase 01 static gate):** `supabase`, `psql`, and `docker` are not installed locally; run `supabase/verification/0013_github_private_rpc.sql` and `supabase/verification/0014_security_hardening.sql` against a disposable database before production rollout.
4. **DX caveat:** Running `pnpm typecheck` immediately after `pnpm run cf:build` fails on stale `apps/web/.next/types/validator.ts`; remove `apps/web/.next/types` or run `pnpm typecheck` before `cf:build`.

**Phase 01 Final Decision:** **BLOCKED** (local repairs and JS/TS/Web/Playwright/Cloudflare checks PASS; waiting on remote Windows/Linux/macOS GitHub Actions CI run and Rust verification). Phase 02 has not been started.
