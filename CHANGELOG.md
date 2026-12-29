# Changelog

All notable changes to **Orbit by LostGit Solutions** are documented here.

## [1.0.0-beta.1] — Unreleased Release Candidate (`cand_fbd0d1fc5276`)

> Status: **HOLD** pending root `LICENSE` selection and live Docker/Postgres/MSVC/Razorpay sandbox verification.

### Added (Phases 01–15)

- Local-first monorepo foundation, iterative scanner, framework detection, CLI (`v0.6.0`), and Vite/Tauri Desktop frontend.
- Storage intelligence (`@orbit/storage`, `@orbit/duplicates`, `@orbit/indexer`, `@orbit/insights`, `@orbit/reports`).
- Safe cleanup, hibernation/restoration, quarantine recovery journal (`@orbit/policies`, `@orbit/recovery`, `@orbit/cleanup`, `@orbit/lifecycle`).
- Shared dependency store integration & `npm → pnpm` migration (`@orbit/shared-store`, `@orbit/installer`, `@orbit/migration`).
- Rust native engine crates & NDJSON IPC fallback (`@orbit/native-engine`, `crates/*`).
- Single-domain Next.js 16.5.3 website, docs, auth/RBAC/RLS migrations (`0001..0012`), GitHub App integration, cloud workspace orchestration, Orbit Studio IDE, remote build workers & three-layer caching.
- Self-hosting Docker Compose stack, Caddyfiles, `pnpm selfhost:*` CLI, AES-256-GCM encrypted backup/restore, locked upgrades, and `/app/admin/infrastructure`.
- Hosted billing foundation (`@orbit/billing`), Razorpay Test Mode adapter (live payments disabled), atomic quota/spending-cap reservations, reconciliation CLI, `/pricing`, `/app/settings/billing/**`, and `/app/admin/billing`.
- Phase 15 offline storage benchmark (`benchmarks/phase15-storage-comparison.mjs`), release gate evaluator (`scripts/release/check-release.mjs`), recovery test, workflows, benchmarks, and release docs.
