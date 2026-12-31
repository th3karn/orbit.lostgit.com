# Recovery Phase 08 — Release Rollback Procedures

**Date:** 2026-12-31

## 1. Cloudflare Worker Rollback

1. Record the currently active Worker version ID in Cloudflare Dashboard (`Workers & Pages -> orbit-lostgit-com -> Deployments`).
2. If post-deploy smoke checks fail, trigger immediate version rollback in the Dashboard.
3. Do **not** delete Dashboard secrets during rollback.
4. Keep `ORBIT_PUBLIC_REGISTRATION_ENABLED=false` and `ORBIT_UNTRUSTED_EXECUTION_ENABLED=false`.

## 2. Git / Local Recovery Branch Rollback

All Phase 06, Phase 07, and Phase 08 edits remain local and unpushed on `fix/recovery-phase-06-ci-deployment`. No production state, npm registry, or GitHub Release was modified.

To revert only Phase 08 edits (preserving Phase 06 & 07 edits):

- Remove `apps/web/public/_headers` and `docs/recovery/RECOVERY-PHASE-08-*.md` / `FINAL-PRODUCTION-RELEASE-REPORT.md`.
- Restore `apps/web/next.config.ts` and `apps/web/src/proxy.ts` via `git checkout --`.

## 3. CLI / Desktop Rollback

- No npm packages or Desktop installers were published. For future published releases, use `npm dist-tag` / deprecate bad versions and keep previous known-good GitHub Release assets intact.
