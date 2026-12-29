# Product Requirements — Phase 1

## Objective

Provide JavaScript and TypeScript developers with a reliable, zero-mutation baseline inventory of local repositories, frameworks, package managers, and dependency/cache storage consumption.

## Phase 1 Deliverables

- Multi-package Turborepo + pnpm monorepo (`@orbit/*`) and Cargo workspace (`crates/*`).
- Offline-capable `@orbit/scanner` supporting 16 framework classifications, monorepo workspace resolution, bounded concurrency, depth limits, `AbortSignal` cancellation, and malformed project tolerance.
- Hard-link-aware `@orbit/storage` analyzer distinguishing logical, unique inode, physical, and reclaimable metrics.
- Read-only `@orbit/dependencies` adapters for `npm`, `pnpm`, `Yarn`, and `Bun`.
- Production CLI (`orbit scan`, `orbit stats`, `orbit doctor`) with ANSI-free JSON automation mode.
- Unified Next.js App Router web app (`/`, `/doc/*`, `/app/*`, `/login`, `/signup`, `/api/v1/*`) and Tauri 2 desktop foundation.
