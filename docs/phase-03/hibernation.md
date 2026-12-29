# Project Dependency Hibernation

Project hibernation transitions inactive or user-selected projects to a recoverable, low-storage state while keeping source code, configuration, lockfiles, and secrets intact (`@orbit/lifecycle`).

## Modes

- `DEPENDENCIES_ONLY`: removes eligible `node_modules` trees only.
- `CACHES_ONLY`: removes eligible framework caches only (`.next/cache`, `.turbo`, `.vite`, `.parcel-cache`, `node_modules/.cache`).
- `STANDARD`: removes eligible `node_modules` and framework caches.
- `CUSTOM`: explicitly includes build outputs alongside dependencies and caches.

## Secret-Free Restoration Manifests

Each completed hibernation persists a schema-validated `HibernationManifestRecord` (`3.0.0`) inside SQLite (`hibernation_manifests`) and `%LOCALAPPDATA%/Orbit/manifests/<id>.json`. Manifests record only structural metadata (package manager, detected lockfiles, fingerprints, restore command preview, readiness state, boolean flags `hasEnvFilePresence` / `hasPackageManagerConfigFiles`) and never store `.env*` secrets or registry tokens.

## Workspace Root Guard

Hibernating a monorepo root affecting workspace members requires explicit `--ack-workspace` approval so nested workspace packages are never unexpectedly broken.
