# Intelligent Installation Engine (`@orbit/installer`)

`planProjectInstallation` preserves each project's declared package manager (`npm` stays `npm`, `pnpm` stays `pnpm`) and never silently migrates during `orbit install`.

- Default safety controls: `--ignore-scripts`, `--ignore-pnpmfile`, sanitized subprocess environment, credential redaction, structured argv (`shell: false`).
- Package operations (`add`, `remove`, `update`, `outdated`, `why`) enforce `validatePackageSpec` rejecting leading `-` flags, control chars, whitespace, and shell metacharacters.
