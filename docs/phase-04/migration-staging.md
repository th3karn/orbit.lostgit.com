# Isolated Migration Staging

`stageMigrationInIsolation` operates strictly inside `resolveOrbitStagingDir()` (`%LOCALAPPDATA%\LostGit\Orbit\staging\<planId>`):

1. Copies only `package.json` and the npm lockfile (never `.env*`, credentials, or existing `node_modules`).
2. Runs `pnpm import --ignore-workspace` inside staging.
3. Parses and compares normalized `npm` vs `pnpm` dependency graphs (`compareDependencyGraphs`).
4. Runs `pnpm install --frozen-lockfile --ignore-scripts --ignore-pnpmfile --ignore-workspace`.
5. Leaves the original source project completely untouched until explicit `orbit migrate apply <planId> --confirm <planId>`.
