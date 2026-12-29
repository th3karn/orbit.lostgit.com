# Project Protection Rules

Orbit enforces built-in structural protections alongside user-configurable protection rules (`project_protections` SQLite table).

## Scopes

- `full-project` — Excludes the entire project from cleanup planning, bulk operations, and hibernation.
- `dependencies` — Excludes project `node_modules` from cleanup while permitting framework caches.
- `build-artifacts` — Preserves `dist`, `build`, and `out`.
- `directory` — Protects a specific subtree path.
- `exclude-recommendations` — Excludes from cleanup insights/recommendations.

Changing project protection rules automatically updates `policyFingerprint` and invalidates any previously computed stale cleanup plans targeting affected paths.
