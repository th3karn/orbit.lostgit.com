# Phase 02 Storage Intelligence Architecture

## Overview

Phase 02 extends Orbit's Phase 01 scanner and storage foundation into an end-to-end read-only storage intelligence platform without recreating existing packages or introducing circular dependencies.

## Acyclic Package Graph

- `@orbit/types` -> pure models & Zod schemas (browser-safe)
- `@orbit/config`, `@orbit/logger` -> configuration constants, AppData resolver (`@orbit/config/node`), redacting stderr logger
- `@orbit/storage`, `@orbit/dependencies`, `@orbit/cache` -> storage measurement, identity tracking, store recognition, read-only package adapters & dependency matrix
- `@orbit/scanner`, `@orbit/duplicates` -> iterative BFS discovery, staged duplicate file pipeline, installed package inspector
- `@orbit/indexer`, `@orbit/insights`, `@orbit/reports` -> SQLite index/history, inactivity & overlap-aware recommendations, safe JSON/CSV/HTML exporters
- `@orbit/core` -> `OrbitEngine.analyzeWorkspace()` single-pass orchestration
- `apps/cli`, `apps/web`, `apps/desktop` -> independent presentation interfaces consuming contracts without sharing mutable runtime state

## Strict Read-Only Boundaries

- Phase 02 never deletes, moves, or hard-link replaces user project files.
- Manifests and lockfiles (`.pnp.cjs`, `package.json`, `pnpm-workspace.yaml`) are read strictly as static data; zero scripts or `./node_modules/.bin` executables run.
- Symlinks and Windows junctions are skipped by default in traversal, identity inspection, package indexing, and atomic report writing.
