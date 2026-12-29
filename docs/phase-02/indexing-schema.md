# SQLite Index & Snapshot History Schema

Implemented in `packages/indexer/src/`.

## Storage Location & Drivers

- Default path: `%LOCALAPPDATA%\LostGit\Orbit\index.db` on Windows (`$XDG_DATA_HOME/orbit/index.db` on Linux, `~/Library/Application Support/Orbit/index.db` on macOS). Index files are never written inside scanned user projects.
- Drivers: Node built-in `node:sqlite` (`DatabaseSync`, WAL mode + `PRAGMA busy_timeout = 5000`) primary; WebAssembly `sql.js` atomic fallback when `node:sqlite` is unavailable.
- Integrity check: Runs `PRAGMA integrity_check(1)` on open and refuses corrupted databases without deleting them, instructing recovery via `orbit index rebuild`.

## Schema v1 Tables (`migrations/schema.ts`)

- `schema_migrations`, `scan_roots`, `scan_sessions`, `projects`, `project_snapshots`
- `filesystem_volumes`, `file_identities`, `file_observations`
- `content_hashes` (keyed by volume + fileId/path, validated against both `logical_bytes` AND `mtime_ms`)
- `package_instances`, `package_references`, `duplicate_groups`, `duplicate_members`
- `storage_snapshots` (`project_totals_json`, lossless `TEXT` byte columns)
- `recommendations`, `scan_diagnostics`
