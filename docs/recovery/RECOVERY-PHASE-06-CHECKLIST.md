# Recovery Phase 06 — Acceptance Checklist

- [x] Latest repository baseline verified (`51e3374` on `main`; working on `fix/recovery-phase-06-ci-deployment`)
- [x] macOS failure root cause analyzed (APFS `clonefile` vs hard links + `bigint` `lstat` fix in `sharing.ts`)
- [x] Explicit hard-link, default-mode oracle, and identical-content negative regression tests added
- [x] Local Windows verification passed (`14/14` commands exit `0`)
- [x] Release provenance added to `/api/v1/version` (non-hardcoded env SHA, `schemaTarget: 0014`, `no-store`)
- [x] CI hardened with `concurrency` and mandatory `ci-gate` job
- [x] Rollback & deployment docs completed
- [ ] **PENDING:** Push `fix/recovery-phase-06-ci-deployment` / merge to `main` and confirm **all 9 CI jobs + `ci-gate`** pass (especially `macos-latest` integration test)
- [ ] **PENDING:** Reconcile Cloudflare Dashboard duplicate plain-text overrides & add `GITHUB_APP_PRIVATE_KEY` Runtime Secret
- [ ] **PENDING:** Authorized Cloudflare production deploy verified matching commit SHA
- [ ] **PENDING:** Live smoke tests confirm `schemaTarget: "0014_security_hardening_and_rls_fixes"`, `localOnly: false`, and truthful readiness/GitHub status

**Phase 06 Verdict:** **`BLOCKED`** (implementation & local checks complete; awaiting remote `macos-latest` CI pass, Dashboard reconciliation, and authorized deploy verification).
