# Orbit Phase 15 — Recovery & Rollback Verification

## 1. Local Project Recovery (Verified)

- **Test:** `tests/integration/phase15-recovery-and-isolation.test.ts` (`PASS`, `81 ms`)
- **Conditions tested:** Unicode + spaces path (`project-α (spaces)`), neighbor project (`project-β`) sharing hard-linked package content, external sentinel file (`DO_NOT_TOUCH`), interrupted hibernation move to quarantine before journal commit.
- **Observed outcome:**
  - External sentinel untouched (`DO_NOT_TOUCH`).
  - Neighbor `project-β` remained readable and identical.
  - First recovery returned `RESTORED`; second repeat recovery returned `ALREADY_RECOVERED` (idempotent, zero duplicate writes).

## 2. Self-Hosted Encrypted Backup, Restore & Upgrade Rollback (Verified Locally)

- **Test:** `packages/self-host/tests/self-host-acceptance.test.ts` (`PASS`, `5/5`)
- **Backup & Restore:**
  - AES-256-GCM authenticated envelope (`ORBITENC1`) with `backup.key` stored outside archives.
  - Pre-commit backup failure preserved previous `latest.json`.
  - Restored into a second empty installation with safe validation mode (outbound mail, webhooks, scheduled jobs, and worker claims disabled).
  - Restored artifact digest matched original SHA-256 byte-for-byte; second organization denied access (`null`).
  - Non-empty destination, corrupted archive, and wrong key all rejected before activation.
- **Upgrade & Rollback:**
  - Locked upgrade `0010 → 0011` took a verified pre-upgrade backup and updated schema state cleanly.
  - Injected migration failure preserved diagnostic JSON and rolled back to `0011_self_host_and_operations`.

## 3. Stop Conditions & Unverified Live Drills

- **Stop upgrade immediately** if pre-upgrade backup fails verification, disk headroom is below threshold, or migration lock is held.
- **Disable hosted compute / checkout independently** via `ORBIT_UNTRUSTED_EXECUTION_ENABLED=false` and keeping `providerPlanId = null` (local CLI & self-hosting remain unaffected).
- **Still pending (requires Linux/Docker host):** Live `pg_dump`/`pg_restore` against PostgreSQL 15 and full multi-container Compose restart drill.
