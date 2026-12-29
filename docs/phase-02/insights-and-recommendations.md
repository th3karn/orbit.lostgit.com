# Inactivity Indicators & Overlap-Aware Recommendations

Implemented in `packages/insights/src/`.

## Source-Timestamp Inactivity Brackets (`analysis/inactivity.ts`)

Uses `project.lastModifiedAt` (sourced exclusively from `package.json`, lockfiles, and bounded source files—never `node_modules` mtime, `atime`, or Git hooks/subprocesses):

- `0–7` days -> `active-candidate`
- `8–30` days -> `recently-modified`
- `31–60` days -> `potentially-inactive`
- `61–90` days -> `inactive-candidate`
- `> 90` days -> `long-term-inactive-candidate`
- Missing or >24h future clock skew -> `unknown`

## Overlap-Aware Recommendation Budgets (`recommendations/engine.ts`)

Covers 10 recommendation categories (`existing-shared-utilization`, `large-inactive-dependencies`, `repeated-package-contents`, `repeated-dependency-versions`, `large-framework-caches`, `large-build-artifacts`, `pnpm-migration-opportunity`, `multiple-lockfiles`, `large-global-caches`, `oversized-dependency-directory`). Per-project unclaimed dependency/cache/build budgets ensure summed `overlapAdjustedLogicalOpportunityBytes` never double-counts bytes already claimed by higher-confidence duplicate or inactive cleanup findings.
