# Maintenance Policies

Maintenance policies (`maintenance_policies` SQLite table) govern default strategy, retention windows, inactivity thresholds, and lockfile enforcement.

## Default Policy (`default`)

- `defaultStrategy`: `"same-volume-quarantine"`
- `quarantineRetentionDays`: `14`
- `inactivityMinDays`: `60`
- `requireLockfileForDependencyCleanup`: `true`
- `requireTrustedScriptsPrompt`: `true`
- `scheduleEnabled`: `false`
- `scheduleInterval`: `"disabled"`
- `notifyOnLargeCaches`: `true`

Policies are validated using `MaintenancePolicyConfigSchema` before saving.
