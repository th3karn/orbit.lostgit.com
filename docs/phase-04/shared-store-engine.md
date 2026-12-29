# Shared Store Engine (`@orbit/shared-store`)

`SharedStoreService` discovers effective `pnpm` content-addressable stores via `pnpm store path` (and optional `pnpm store status`) without mutating global configuration or assuming private internal store directory layouts.

## Key Principles

1. Same-volume awareness compares `volumeId` values, never physical hardware disk names.
2. Store logical usage is capped (`maxFiles`) and reported independently from per-project logical sizes.
3. No automatic store pruning or in-place mutation of shared files is permitted.
