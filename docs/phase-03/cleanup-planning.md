# Immutable Cleanup Planning & Staleness Detection

`createCleanupPlan` persists dry-run cleanup and hibernation plans in SQLite (`cleanup_plans`, `cleanup_candidates`) with:

- `planId`: unique execution handle (`plan_<hex>`)
- `planDigest`: SHA-256 over canonical candidate roots, identities, relative paths, sizes, operation type, recovery strategy, and `policyFingerprint`
- `policyFingerprint`: SHA-256 over active `MaintenancePolicyConfig`, active `project_protections`, and project `package.json` + lockfile contents
- `expiresAt`: bounded TTL (default 1 hour)
- `dryRunOnly: true` for initial preview creation

## Invalidating Stale Plans

Before authorizing or executing a plan, `validateStoredPlanIntegrity` checks:

1. Plan status (`CANCELLED`, `COMPLETED`, `EXPIRED`, `INVALIDATED` fail immediately).
2. Canonical digest integrity (`planDigest` mismatch marks `INVALIDATED`).
3. Expiration timestamp (`expiresAt` marks `EXPIRED`).
4. Live `policyFingerprint` (any change to `package.json`, lockfiles, policies, or protections marks `INVALIDATED`).
5. Per-candidate containment and filesystem `(volumeId, fileId)` identity match.
