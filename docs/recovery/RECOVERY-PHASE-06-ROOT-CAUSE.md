# Recovery Phase 06 — Root Cause Analysis (macOS CI Failure)

**Baseline Run:** `https://github.com/th3karn/orbit.lostgit.com/actions/runs/52961989110`  
**Failed Job:** `https://github.com/th3karn/orbit.lostgit.com/actions/runs/52961989110/job/163976811851` (`macos-latest`)  
**Affected File:** `tests/integration/phase4-real-pnpm-migration.test.ts`  
**Observed Error:**

```text
AssertionError: Expected: SHARED_FILE_IDENTITY_CONFIRMED
Received: DISTINCT_FILE_IDENTITIES
```

## Classification

**Combined: (C) Platform filesystem capability difference + (B) Test setup assumption + (A) Minor 64-bit inode precision bug uncovered during audit.**

## Root Cause Findings

1. **Primary cause (macOS APFS `clonefile` vs hard links):**
   - `phase4-real-pnpm-migration.test.ts` ran `pnpm install` without specifying `package-import-method`.
   - On **Linux (ext4)** and **Windows (NTFS)**, `pnpm`'s default `auto` selects **hard links**, producing identical `(dev, ino)` and `nlink > 1` → `SHARED_FILE_IDENTITY_CONFIRMED`.
   - On **macOS (APFS)**, `pnpm`'s default `auto` prefers **copy-on-write cloning (`clonefile`)**, producing **distinct inodes (`nlink = 1`)** even though disk blocks are shared.
   - Orbit's `measureDependencySharing()` therefore **accurately** reported `DISTINCT_FILE_IDENTITIES` because Node.js `lstat` cannot distinguish CoW clones from distinct copies portably.
2. **Secondary finding uncovered during audit (64-bit inode precision):**
   - `packages/storage/src/volume.ts` already used `fs.lstat(..., { bigint: true })`, **but** `packages/shared-store/src/measurements/sharing.ts` used `fs.lstat(full)` without `{ bigint: true }`, risking precision loss on 64-bit NTFS/APFS inode numbers above `2^53 - 1`, and did not exclude `st.ino <= 0n`.
   - Fixed by switching `sharing.ts` to `fs.lstat(full, { bigint: true })` and tracking `unknownIdentityFileCount` → `SHARING_UNKNOWN`.

## Honest Fix (No Weakened Assertions)

- **Scenario 1 (explicit hard-link mode):** Passes `pnpm_config_package_import_method=hardlink` and `--config.package-import-method=hardlink`, verifies matching `(dev, ino)` via an independent `bigint` `lstat` oracle, and still strictly asserts `SHARED_FILE_IDENTITY_CONFIRMED` and `sharedFileCount > 0`.
- **Scenario 2 (default `pnpm` import mode):** Uses an independent `bigint` `lstat` oracle to assert `SHARED_FILE_IDENTITY_CONFIRMED` iff hard links exist and `DISTINCT_FILE_IDENTITIES` otherwise.
- **Scenario 3 (distinct identical-content files):** Confirms matching bytes never falsely produce `SHARED_FILE_IDENTITY_CONFIRMED`.

> **Important honesty note:** Local verification ran on Windows (`win32 x64`). macOS verification requires pushing this branch to trigger the GitHub-hosted `macos-latest` runner.
