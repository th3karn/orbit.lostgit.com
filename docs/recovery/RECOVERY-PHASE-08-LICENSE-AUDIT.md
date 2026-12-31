# Recovery Phase 08 — Open-Source Licensing & Governance Audit

**Date:** 2026-12-31  
**Gate 08-B Verdict:** `HOLD` / `BLOCKED` (root `LICENSE` file is **still missing**; owner selection required — no license committed without authorization)

## 1. Current Repository Governance Status

| File                                        | Present          | Notes                                                                     |
| ------------------------------------------- | ---------------- | ------------------------------------------------------------------------- |
| `LICENSE`                                   | **NO (BLOCKER)** | Causes `pnpm check:release` to return `HOLD` for Orbit Core and Orbit CLI |
| `NOTICE`                                    | **NO**           | Required if owner chooses `Apache-2.0`                                    |
| `SUPPORT.md`                                | **NO**           | Recommended for public beta issue triage                                  |
| `CHANGELOG.md`                              | YES              | Exists (needs version alignment once owner approves beta tag)             |
| `CONTRIBUTING.md`                           | YES              | Correctly notes final license selection pending owner approval            |
| `CODE_OF_CONDUCT.md`                        | YES              | Exists                                                                    |
| `SECURITY.md`                               | YES              | Documents `security@lostgit.com` & core security boundaries               |
| `.github/ISSUE_TEMPLATE/bug_report.md`      | YES              | Exists                                                                    |
| `.github/ISSUE_TEMPLATE/feature_request.md` | YES              | Exists                                                                    |
| `.github/pull_request_template.md`          | YES              | Exists                                                                    |

## 2. License Options Comparison (For Owner Decision)

| License        | Commercial Use   | Redistribution & Modification | Patent Grant                            | Copyleft / SaaS Disclosure             | Best Fit for Orbit                                                                          |
| -------------- | ---------------- | ----------------------------- | --------------------------------------- | -------------------------------------- | ------------------------------------------------------------------------------------------- |
| **MIT**        | Yes              | Yes (minimal terms)           | Implicit / none explicit                | None                                   | Maximum developer adoption, simplest ecosystem fit                                          |
| **Apache-2.0** | Yes              | Yes (`NOTICE` preserved)      | **Explicit patent grant + retaliation** | None                                   | Strongest permissive choice for infrastructure + enterprise trust                           |
| **MPL-2.0**    | Yes              | Yes (file-level copyleft)     | Explicit patent grant                   | File-level only                        | Balanced if you want modifications to Orbit files shared back                               |
| **AGPL-3.0**   | Yes (under AGPL) | Yes (strong copyleft)         | Explicit patent grant                   | **Network SaaS users must get source** | Strongest protection against closed-source hosted clones; may deter some corporate adopters |

**No license was written automatically.** `CONTRIBUTING.md` mentions `Apache-2.0` vs `AGPL-3.0`. Owner must confirm the exact license (and copyright line, e.g., `Copyright © 2026 LostGit Solutions`) before adding `LICENSE`, `NOTICE`, and `"license"` fields to publishable `package.json` files.

## 3. Third-Party Dependency License Audit

- Automated full SPDX/license-checker tooling is **not installed** in this repo yet.
- Before public distribution (especially bundled CLI/Desktop binaries or Docker images), run a verified license audit over `pnpm-lock.yaml` and `Cargo.lock` to verify redistribution compatibility and generate required copyright/attribution notices.
