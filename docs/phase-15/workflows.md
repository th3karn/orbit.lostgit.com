# Orbit Phase 15 — Verified Workflow Diagrams

All five diagrams reflect the actual implemented architecture and link directly to their verification evidence.

## Workflow 1 · Measure storage savings

```mermaid
flowchart TD
    A["Prepare matched projects"]
    B{"Do all three builds pass?"}
    C["Correct the fixture"]
    D["Measure the full footprint"]
    E{"Is physical allocation reliable?"}
    F["Report the limitation"]
    G["Compare the second install"]
    A --> B
    B -->|No| C
    B -->|Yes| D
    D --> E
    E -->|No| F
    E -->|Yes| G
```

**Evidence:** [storage-benchmark.json](evidence/storage-benchmark.json) via `benchmarks/phase15-storage-comparison.mjs` (5 rotated offline reps on Windows 11 NTFS; physical block allocation unavailable via Node alone, so inode-deduplicated `(dev, ino)` unique bytes are reported honestly).

## Workflow 2 · Recover a local project

```mermaid
flowchart TD
    A["Create two disposable projects"]
    B{"Is the target safe to modify?"}
    C["Stop before mutation"]
    D["Interrupt hibernation and restart"]
    E{"Do both applications still work?"}
    F["Preserve recovery data"]
    G["Repeat recovery safely"]
    A --> B
    B -->|No| C
    B -->|Yes| D
    D --> E
    E -->|No| F
    E -->|Yes| G
```

**Evidence:** `tests/integration/phase15-recovery-and-isolation.test.ts` (`PASS`, `81 ms` — Unicode & spaces path, external sentinel untouched, neighbor intact, idempotent second recovery).

## Workflow 3 · Settle a hosted build once

```mermaid
flowchart TD
    A["Submit two requests at once"]
    B{"Did exactly one request win?"}
    C["Block hosted compute"]
    D["Finish after 30 seconds"]
    E{"Are 30 seconds still available?"}
    F["Reconcile the ledger"]
    G["Verify independent operation"]
    A --> B
    B -->|No| C
    B -->|Yes| D
    D --> E
    E -->|No| F
    E -->|Yes| G
```

**Evidence:** `packages/billing/tests/billing-acceptance.test.ts` (`PASS`, `9/9`) & `scripts/billing/reconcile.mjs` (`PASS`). Live PostgreSQL concurrency test **BLOCKED** (Docker/Supabase/psql absent).

## Workflow 4 · Rehearse rollback

```mermaid
flowchart TD
    A["Create a recovery point"]
    B{"Is the backup restorable?"}
    C["Stop the upgrade"]
    D["Interrupt the upgrade"]
    E{"Can the prior binary read the schema?"}
    F["Use an isolated restore"]
    G["Start the compatible version"]
    H["Verify recovery before resuming writes"]
    A --> B
    B -->|No| C
    B -->|Yes| D
    D --> E
    E -->|No| F
    E -->|Yes| G
    F --> H
    G --> H
```

**Evidence:** `packages/self-host/tests/self-host-acceptance.test.ts` (`PASS`, `5/5`) — AES-256-GCM backup, empty-target restore, byte-identical artifact SHA-256, injected migration failure preserving diagnostics & rollback.

## Workflow 5 · Decide release readiness

```mermaid
flowchart TD
    A["Freeze the candidate"]
    B{"Are all required checks recorded?"}
    C["Mark the target blocked"]
    D["Inspect the results"]
    E{"Did every required check pass?"}
    F["Hold the affected release"]
    G["Submit for maintainer review"]
    A --> B
    B -->|No| C
    B -->|Yes| D
    D --> E
    E -->|No| F
    E -->|Yes| G
```

**Evidence:** [release-matrix.json](evidence/release-matrix.json) via `scripts/release/check-release.mjs check` (exits `1` because overall decision is **`HOLD`**).
