# Recovery Phase 08 — Backup, Restore & Disaster Recovery

**Date:** 2026-12-31  
**Gate 08-M Verdict:** `BLOCKED` (live backup/restore drill not executed; Supabase plan backup capabilities not confirmed)

## 1. Data Classification

| Data Class                                                                  | Durable / Replaceable | Backup Responsibility                                                  |
| --------------------------------------------------------------------------- | --------------------- | ---------------------------------------------------------------------- |
| Local developer projects & lockfiles                                        | Durable (user-owned)  | Developer's own Git/backups (Orbit never deletes without confirmation) |
| Local `node_modules` / pnpm content-addressable store                       | Replaceable           | Excluded from backups                                                  |
| Supabase PostgreSQL (`profiles`, `organizations`, `workspaces`, `github_*`) | Durable               | Supabase backup/PITR (depends on selected plan — **unverified**)       |
| Private Supabase Storage buckets                                            | Durable               | Must be backed up separately if enabled                                |
| Cloudflare Worker Dashboard secrets                                         | Durable (sensitive)   | Owner password manager / encrypted vault                               |
| Repository source & migrations (`0001..0014`)                               | Durable               | GitHub repository (`th3karn/orbit.lostgit.com`)                        |

## 2. Recovery Drill Status

- **Self-host AES-256-GCM backup/restore module (`@orbit/self-host`):** exists in repository (unit-tested in earlier phases; live VPS/Docker Compose drill not executed).
- **Production Supabase backup/PITR:** **UNVERIFIED** — owner must check actual Supabase plan retention window before onboarding external users.
- **Disposable DB restore test:** `BLOCKED` (no `psql`/`pg_dump`/`docker` locally).

## 3. Rollback & Schema Compatibility Rules

- Never execute `supabase db reset` on production.
- Never re-run `supabase/setup/Orbit-Complete-Database-0001-0014.sql` on an existing database.
- Always record active Cloudflare Worker version ID prior to any approved deployment.
