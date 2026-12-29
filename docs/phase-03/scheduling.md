# Optional Maintenance Scheduling Foundation

Phase 03 establishes read-only policy contracts and CLI diagnostics (`orbit schedule status`, `orbit schedule preview`, `orbit schedule disable`) without enabling background deletion or registering operating system Task Scheduler / launchd / systemd services.

## Safety Constraints

- `scheduleEnabled` defaults strictly to `false` (`interval = "disabled"`).
- `previewScheduledMaintenance` returns read-only maintenance recommendations and quarantine expiry notices without mutating project directories or purging files.
- Background automation requires a running process and remains explicitly opt-in rather than silent.
