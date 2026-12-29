# Contributing to Orbit

Thank you for your interest in contributing to **Orbit by LostGit Solutions**.

## Local Development Workflow

1. Fork and clone the repository.
2. Ensure Node.js LTS (`>= 20.18.0`) and `pnpm` (`>= 10.0.0`) are installed.
3. Run `pnpm install` from the repository root.
4. Make focused changes inside the relevant `packages/*`, `apps/*`, or `crates/*`.
5. Add automated tests using temporary fixtures in `os.tmpdir()` and isolate SQLite, quarantine, staging, backup, and store state via `ORBIT_DATA_DIR`, `ORBIT_QUARANTINE_DIR`, `ORBIT_STAGING_DIR`, `ORBIT_MIGRATION_BACKUPS_DIR`, `--store-dir`, `npm_config_cache`, and `--index-path` — never test cleanup, hibernation, installation, or migration against real personal repositories, global package manager stores, or the Orbit workspace itself.
6. Run verification before opening a pull request:

```bash
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build:cli
pnpm build:web
```

## Licensing Notice

Final open-source license selection (`Apache-2.0` vs `AGPL-3.0`) is currently pending owner approval. Do not publish derived public packages prior to license finalization.
