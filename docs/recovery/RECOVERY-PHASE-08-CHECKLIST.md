# Recovery Phase 08 — Final Release Checklist

**Date:** 2026-12-31  
**Baseline Commit:** `51e3374d85fecff96772f30cd6168bc3cb4dff11` (+ local uncommitted Phase 06–08 edits)

## Mandatory Gates

- [ ] Recovery Phase 06 verified remotely on GitHub (`ci-gate` `9/9`, including macOS)
- [ ] Recovery Phase 07 verified for hosted release (live audit SQL, disposable RLS, auth, GitHub ownership binding, sync worker)
- [x] Windows CI passed on `51e3374` (and local Phase 06–08 checks passed)
- [x] Linux CI passed on `51e3374`
- [ ] macOS integration tests passed remotely (`51e3374` failed; local fix awaiting push/CI)
- [x] Rust compilation & tests passed across Windows/Linux/macOS on `51e3374` (local host blocked by `rustc 1.94.1` < MSRV `1.97` & missing MSVC `link.exe`)
- [x] Formatting (`pnpm format:check`), ESLint, TypeScript, web build, and Cloudflare `cf:build` passed locally
- [x] Playwright E2E passed locally (exact count recorded in `RECOVERY-PHASE-08-REPORT.md`)
- [x] Secret pattern scan returned `0` tracked matches (`gitleaks` unavailable locally)
- [ ] Dependency vulnerabilities resolved (`pnpm audit --prod`: 1 moderate `fflate`; `pnpm audit`: 4 high dev-only `ws`)
- [ ] `cargo-audit` / CycloneDX/SPDX SBOM generated (tools unavailable locally)
- [ ] Owner-approved root `LICENSE` file committed (`check:release` currently `HOLD`)
- [ ] Third-party dependency license audit completed
- [x] Baseline HTTP security headers added locally (`next.config.ts`, `proxy.ts`, `public/_headers`) — `Report-Only` CSP
- [ ] Security headers verified live on deployed `https://orbit.lostgit.com`
- [x] Offline deterministic storage benchmark executed (`pnpm bench:storage`, 5 rotated reps)
- [ ] Live registry multi-framework benchmarks executed (Express, MERN, React, Next.js, monorepo)
- [ ] CLI standalone packaging fixed (`"files"` allowlist + bundle/publish 19 `workspace:*` deps + npm name check)
- [ ] Advertised Desktop installers built, smoke-tested, checksummed, and signing status finalized (currently **UNSIGNED**)
- [ ] Live production Worker redeployed from tested commit with `GITHUB_APP_PRIVATE_KEY` configured
- [ ] Live Supabase Auth, RLS, GitHub App, webhook replay, and deployed sync consumer verified
- [ ] Edge rate limits / Turnstile bot protection configured before enabling public registration
- [ ] Production Supabase backup/PITR plan verified and restore drill executed
- [ ] Owner reviewed legal docs (Privacy, Terms, AUP, Data Retention)
- [x] Unverified cloud execution remains disabled (`ORBIT_UNTRUSTED_EXECUTION_ENABLED=false`)
- [ ] Owner explicitly approved exact release scope and public publication
