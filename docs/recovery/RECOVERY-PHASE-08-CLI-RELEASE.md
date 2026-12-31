# Recovery Phase 08 — CLI Release Engineering Audit

**Date:** 2026-12-31  
**Package:** `@orbit/cli` (`apps/cli/package.json`)  
**Current Version:** `0.6.0` (root monorepo `0.1.0`, proposed beta tag `1.0.0-beta.1`)  
**Gate 08-G Verdict:** `NO-GO` / `BLOCKED` (two packaging blockers confirmed by real `pnpm pack`)

## 1. Real Tarball Packaging Test (`pnpm --filter @orbit/cli pack`)

- **Archive:** `orbit-cli-0.6.0.tgz` (`66,395` bytes)
- **SHA-256:** `7BB02ADD8CBDDB951349E85931A573E30B188E11B1DF251113002D3B8C287DFB`
- **Secret check:** No `.env*`, keys, or credentials included in tarball.

## 2. Confirmed Packaging Blockers

1. **Missing `"files"` allowlist in [`apps/cli/package.json`](file:///c:/Users/HP%20OC/Desktop/orbit.lostgit.com/apps/cli/package.json):**
   - Tarball included `src/**/*.ts`, `tests/cli.test.ts`, and `tsconfig.json` alongside `dist/`.
   - Fix before publishing: add `"files": ["dist", "README.md", "LICENSE"]`.
2. **`"private": true` + 19 `workspace:*` `@orbit/*` dependencies:**
   - `@orbit/cli` depends on `@orbit/core`, `@orbit/storage`, `@orbit/cleanup`, `@orbit/lifecycle`, etc., all marked `"private": true`.
   - Therefore, **external standalone `npm install` of the tarball is NOT currently possible** without either bundling internal `@orbit/*` packages into `dist/` (via `tsup` `noExternal`) or publishing each internal package under a verified npm scope.
3. **Root `LICENSE` file missing** (`check:release` returns `HOLD`).
4. **npm package name availability (`orbit` vs `@lostgit/orbit`):** NOT verified (do not assume `orbit` is available; owner must verify ownership/scope before publishing).

## 3. Do NOT Publish Automatically

- No package was published to npm.
- After resolving blockers 1–3 and verifying standalone install in a clean consumer dir on Windows, Linux, and macOS, follow owner-approved release procedure (`pnpm --filter @orbit/cli pack` -> isolated `npm install <tgz>` -> test `orbit --help`, `--version`, `doctor --json`, `scan` on temp fixture -> owner approves `npm publish`).
