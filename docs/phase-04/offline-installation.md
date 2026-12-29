# Offline Installation Intelligence

- `assessOfflineReadiness` performs read-only checks distinguishing `UNKNOWN`, `CACHE_PRESENT`, `MISSING_DEPENDENCIES`, and `OFFLINE_UNSUPPORTED`.
- `verifyOfflineInIsolation` copies `package.json` and `pnpm-lock.yaml` into a disposable staging directory and runs `pnpm install --offline --frozen-lockfile --ignore-scripts --ignore-pnpmfile`, promoting state to `OFFLINE_INSTALL_VERIFIED` only on exit code `0`.
- Zero silent fallback to online registry fetches.
