# Phase 03 Testing Strategy & Isolated Fixtures

Every Phase 03 test constructs disposable fixtures inside `os.tmpdir()` and isolates Orbit persistence via `ORBIT_DATA_DIR`, `ORBIT_QUARANTINE_DIR`, and `--index-path` inside that temp directory, cleaning up unconditionally in `afterEach`/`finally`. No test touches developer repositories, user home, system directories, or the Orbit repo itself.

## Suites

- `pnpm test:cleanup` (`packages/cleanup/tests/classification-safety.test.ts`): Categories A–F, containment, junctions/symlinks, plan staleness, authorization, locks.
- `pnpm test:recovery` / `pnpm test:fault-injection` (`packages/recovery/tests/quarantine-journal-faults.test.ts`): Same-volume quarantine, symlink-safe purge, restore conflicts, all 12 fault-injection points, crash reconciliation.
- `pnpm test:hibernation` / `pnpm test:restoration` (`packages/lifecycle/tests/hibernation-restoration-bulk.test.ts`): Lifecycle state machine, secret-free hibernation manifests, workspace root guard, quarantine restore, mock locked reinstall, `orbit dev` trust gate, bulk cancellation.
- `pnpm test:filesystem-safety` (`packages/policies/tests/protection.test.ts` + cleanup safety): Critical roots, context-aware `node_modules/<pkg>/src` protection, policies, disabled scheduling.
- `pnpm test:integration` (`tests/integration/phase3-cli.test.ts`): End-to-end compiled CLI (`dist/bin.js`) subprocess verification.
