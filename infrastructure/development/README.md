# Orbit Phase 10 — Local Development Reference Infrastructure

This folder holds the **localhost-only**, explicitly bounded reference setup for verifying Phase 10 workspace lifecycle mechanics when Docker is installed on Linux/WSL2.

## Security Defaults

- Runs non-root (`1000:1000`), `read_only: true`, `cap_drop: [ALL]`, `no-new-privileges:true`.
- Explicit CPU (`1.0`), memory (`2048m`), and PID (`256`) limits.
- `network_mode: none` by default (zero public inbound or host-management network access).
- NEVER mounts the Docker socket, SSH credentials, cloud credentials, or personal repositories.

> **Important:** Ordinary Docker containers do **not** provide hostile multi-tenant isolation. `MANAGED_MULTI_TENANT` remains strictly disabled until verified gVisor/microVM sandboxing and enforced storage/network quotas are deployed.
