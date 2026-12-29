# Phase 04 Testing Strategy

All Phase 04 tests run strictly inside isolated `os.tmpdir()` directories with isolated `ORBIT_DATA_DIR`, `ORBIT_QUARANTINE_DIR`, `ORBIT_STAGING_DIR`, `ORBIT_MIGRATION_BACKUPS_DIR`, `--store-dir`, and `npm_config_cache`. No test touches real developer projects or global stores.

- `packages/dependencies/tests/graphs-compat.test.ts` — detection, spec validation, credential redaction, `npm`/`pnpm` graph parsing & semantic diffing, migration compatibility.
- `packages/shared-store/tests/store-sharing.test.ts` — temp probe capability tests, hard-link vs copy sharing measurement, isolated `pnpm store path` discovery.
- `packages/installer/tests/installer-offline.test.ts` — manager preservation, `--ignore-scripts`, option-injection refusal, `CACHE_PRESENT` vs `OFFLINE_INSTALL_VERIFIED`.
- `packages/migration/tests/fault-injection.test.ts` — plan staleness, wrong confirm ID, protection blocking, migration fault injection points.
- `tests/integration/phase4-real-pnpm-migration.test.ts` — **real `npm 11.19.0` + `pnpm 12.31.0`** integration against a local in-process mock HTTP registry serving real `.tgz` packages (`@orbit-test`/synthetic `orbit-alpha` v1.0.0 & v2.0.0).
