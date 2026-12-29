# Orbit Phase 05 Architecture & Technical Design

## Acyclic Native Workspace DAG

```text
orbit-contracts
  └── orbit-platform
        └── orbit-filesystem (RAII OwnedWinHandle, bounded walk, containment)
              ├── orbit-scanner (iterative BFS project/framework/PM discovery)
              ├── orbit-storage (checked-arithmetic 7-measurement accumulator)
              └── orbit-duplicates (FIPS 180-4 streaming SHA-256 + byte verification)
orbit-contracts
  ├── orbit-indexer (non-destructive SQLite batch contract; TS remains operational owner)
  ├── orbit-runtime (bounded task registry, ResourceBudget profiles, CancellationToken)
  └── orbit-watcher (disabled-by-default event coalescer & overflow invalidator)
orbit-core (OrbitNativeEngine orchestrator)
  └── orbit-bridge (versioned NDJSON framing, 4 MiB cap, protocol negotiation)
        ├── orbit-engine (standalone binary: --stdio, --doctor, --scan, --duplicates)
        └── apps/desktop/src-tauri (narrow typed Tauri IPC commands)
```

## Key Design Decisions

- **Stdlib-first minimal dependencies**: Added zero new unverified crates to `Cargo.lock`; uses existing workspace `serde`, `serde_json`, `thiserror`, and locked `windows-sys 0.59`.
- **RAII Win32 Handle Ownership**: `OwnedWinHandle` implements `Drop` so metadata-only handles opened with `dwDesiredAccess = 0` and `FILE_FLAG_OPEN_REPARSE_POINT` cannot leak on early return or panic.
- **No Competing SQLite Writers**: TypeScript `@orbit/indexer` retains authoritative ownership of Phases 02–04 operational tables; `orbit-indexer` emits bounded `MetadataBatchBuffer` batches against non-destructive `native_*` tables.
- **Trusted Executable Resolution**: `@orbit/native-engine` resolves `orbit-engine` strictly from explicit env override (`ORBIT_NATIVE_ENGINE_PATH`) or repo `target/release` / `target/debug` — never from untrusted scanned directories.
- **Honest Fallback**: Under `--engine auto`, missing native binaries fall back cleanly to portable TypeScript with explicit stderr notes; `--engine native` fails clearly with actionable guidance.
