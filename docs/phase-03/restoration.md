# Dependency Restoration & `orbit dev`

Hibernated projects can be woken via quarantine restore or locked package manager reinstallation (`packages/lifecycle/src/restoration/wake.ts`).

## Strategy Priority

1. `from-quarantine` (`auto` first choice when an active `QUARANTINED` entry exists): atomically moves dependencies back into place without network access or script execution.
2. `reinstall`: invokes structured argv commands (`execFile`, never concatenated shell strings) built by `buildLockedRestoreCommand`:
   - `npm`: `npm ci --ignore-scripts`
   - `pnpm`: `pnpm install --frozen-lockfile --ignore-scripts`
   - `yarn` (Classic): `yarn install --frozen-lockfile --ignore-scripts`
   - `yarn` (Berry v2+): `yarn install --immutable` with `YARN_ENABLE_SCRIPTS=0` env
   - `bun`: `bun install --frozen-lockfile --ignore-scripts`
3. Refuses reinstallation when lockfiles are absent, package manager executable is missing, `node_modules` already exists unexpectedly, or the lockfile drifted since hibernation without `--allow-lockfile-change`.

## `orbit dev` Trust Boundary

`runOrbitDevWorkflow` automatically wakes missing/hibernated dependencies first (when approved/requested) and checks `package.json` `scripts.dev`. Repository scripts are never executed silently: non-dry runs require explicit `--trust-scripts` (`trustDevScript: true`).
