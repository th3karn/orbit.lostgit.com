# Orbit Phase 10 — Baseline Audit & Runtime Capability Matrix

**Date:** 2026-12-29  
**Baseline version:** `0.6.0` (Phases 01–09 implemented)  
**Target:** Phase 10 — Cloud Workspace Infrastructure, Isolated Runtime, Remote Dependency Management & Compute Orchestration

## 1. Host Runtime Capability Matrix

| Capability                             | Status                      | Notes                                             |
| -------------------------------------- | --------------------------- | ------------------------------------------------- |
| Node.js / pnpm                         | `AVAILABLE`                 | `v26.7.0` / `pnpm 12.31.0`                        |
| Rust / Cargo                           | `PARTIALLY_AVAILABLE`       | `rustc 1.94.1` installed; MSVC `link.exe` missing |
| Docker / Podman / nerdctl              | `UNSUPPORTED` / **MISSING** | Not installed on this workstation                 |
| gVisor (`runsc`) / Firecracker microVM | `UNSUPPORTED` / **MISSING** | Required before enabling `MANAGED_MULTI_TENANT`   |
| Linux cgroups / filesystem quotas      | `UNSUPPORTED`               | Workstation is Windows 11 x64                     |
| Local Supabase (`supabase` / `psql`)   | `BLOCKED` / **MISSING**     | Carried forward from Phases 08–09                 |
| Object Storage (`R2_*` / `S3_*`)       | `NOT_CONFIGURED`            | No credentials present                            |
| GitHub App (`GITHUB_APP_*`)            | `NOT_CONFIGURED`            | Carried forward from Phase 09                     |

## 2. Deployment Mode Admission

- `LOCAL_DEVELOPMENT`: **Blocked on missing Docker**; unit/contract/fault tests run via explicitly marked `FixtureRuntimeProvider` (`simulated: true`).
- `SELF_HOSTED_TRUSTED`: **Disabled by default**; requires explicit operator opt-in and Linux Docker host.
- `MANAGED_MULTI_TENANT`: **STRICTLY DISABLED** — requires verified sandbox isolation (`gvisor` or `microvm`), enforced CPU/RAM/PID/storage quotas, network policy enforcement, and worker auth.

## 3. Security Boundaries

- Control plane (`apps/web`) never executes user repositories or mounts Docker sockets.
- No paid cloud infrastructure provisioned, no public compute exposed, no production DBs touched.
- Platform secrets (`SUPABASE_SECRET_KEY`, `GITHUB_APP_PRIVATE_KEY`, object storage keys) are never injected into workspace runtimes.
