# Phase 02 Testing Strategy & Coverage

Implemented across workspace unit packages, compiled CLI binary integration suites, and Playwright E2E checks:

- `@orbit/storage/tests/phase2-storage.test.ts`: Hard-link deduplication across projects, external link detection, `unavailable` Windows allocation vs `null` confirmed recovery, pnpm virtual/CAS store inspection.
- `@orbit/duplicates/tests/duplicates.test.ts`: `quick`/`standard`/`deep` pipeline modes, equal-size hash rejection, zero-length skip, `.env*` secret exclusion, `filesByteVerified` exactness, package content mismatch detection, nested `node_modules` isolation, and Yarn `.pnp.cjs` non-execution canary guard.
- `@orbit/dependencies/tests/matrix.test.ts`: Cross-project dependency matrix filtering (`framework`, `duplicatesOnly`) and byte aggregation.
- `@orbit/indexer/tests/indexer.test.ts`: SQLite WAL migrations, incremental cache hit/miss invalidation, snapshot delta comparisons (`+`/`-`, scope/partial incompatibility flags), corrupted DB preservation, and WebAssembly `sql.js` fallback.
- `@orbit/insights/tests/insights.test.ts`: Source-mtime inactivity brackets + future clock-skew guard + per-project overlap budget conservation.
- `@orbit/reports/tests/reports.test.ts`: CSV formula injection neutralization (`=`, `+`, `-`, `@`), HTML XSS `<script>` escaping & CSP, cross-platform `--redact-paths`, lossless Zod JSON roundtrip, overwrite guard, and symlink destination rejection.
- `tests/integration/phase2-cli.test.ts`: Subprocess validation of compiled `apps/cli/dist/bin.js` across `analyze`, `duplicates`, `storage`, `deps`, `insights`, `index status`, `history`, and `report` (`csv`/`html`/`json`), confirming zero mutations inside temp projects.
- `tests/e2e/web.spec.ts`: Playwright verification covering API routes, interactive homepage tabs, theme toggle, 404/error handling, Phase 02 Storage Intelligence local sample viewer & tabs, new docs pages (`/doc/storage-analysis`, `/doc/privacy`), and 7 responsive viewports (`360x800`–`1920x1080`).
