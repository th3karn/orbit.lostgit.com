# Orbit Phase 15 — Release Candidate Report (`v1.0.0-beta.1` Proposed)

**Candidate ID:** `cand_fbd0d1fc5276`  
**Overall Decision:** **`HOLD`** (do NOT publish, tag, deploy, or enable live billing)

## 1. Release Artifacts & SHA-256 Checksums

| Artifact                                        | SHA-256                                                            |
| ----------------------------------------------- | ------------------------------------------------------------------ |
| `apps/cli/dist/bin.js`                          | `621AA8E0D5FB59BFE6524196DC50F12F8A5F1C785D61248C84B1272B342E894F` |
| `apps/cli/dist/chunk-K2ZG7XL4.js`               | `07A29FE0F3FF22E95F8457FF349CB8D79B80C413D4B0A5AEEF55BA6BA9D6DC95` |
| `apps/desktop/dist/index.html`                  | `0150CC4C53260053FE645E50995457F9ADC70017104AB95810775C6A956CB696` |
| `docs/phase-15/evidence/storage-benchmark.json` | `97DEC870CB4D4A0784A5119511F4EC691C1BC22D9F0481F3DF413FEFE936E525` |

## 2. Draft Release Notes (Unpublished Candidate)

- **Orbit Core & CLI (`v0.6.0`):** Project scanning, duplicate detection, SQLite indexing, safe cleanup plans, hibernation/wake, `pnpm` shared-store reuse & npm→pnpm migration, offline-capable operation.
- **Orbit Website & Docs:** Single-domain Next.js 16.5.3 app (`176/176` static pages), interactive guides, `/doc/self-host/**`, `/doc/cloud/**`, `/pricing`, Playwright E2E (`12/12`).
- **Orbit Self-Hosted:** Compose stacks, non-root Dockerfiles, Caddy reverse proxy, cross-platform `pnpm selfhost:*` CLI, AES-256-GCM encrypted backup/restore, locked upgrades, `/app/admin/infrastructure`.
- **Orbit Cloud, Studio & Billing (Foundation / Test Mode):** Contracts, local two-worker cache, Studio shell, atomic billing ledger & Razorpay Test Mode adapter (live charges strictly disabled).

## 3. Required Maintainer Approvals Before Any Publication

1. Add approved root `LICENSE` file (clears `HOLD` on Orbit Core & CLI).
2. Run live PostgreSQL (`0001..0012` RLS & concurrent double-reservation test) on a Linux/Docker host.
3. Run live Docker Compose & `pg_dump`/`pg_restore` self-host drill on Linux VPS.
4. Build & sign native Rust/Tauri installers on Windows (MSVC `link.exe`), macOS, and Linux.
5. Configure Razorpay Test Mode (`rzp_test_*`) keys & complete commercial/tax review before enabling live billing.
6. Explicit human sign-off before tagging, pushing, publishing npm packages, changing DNS, or deploying.
