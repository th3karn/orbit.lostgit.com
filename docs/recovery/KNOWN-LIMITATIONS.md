# Orbit Known Limitations & Deferred Scope

Transparent inventory of items that are **not** production-ready as of Recovery Phase 05.

1. **Missing root `LICENSE` file (`FAILED` / release `HOLD`):** Blocks public open-source release of Orbit Core and CLI (`pnpm check:release` exit `1`).
2. **Remote GitHub Actions confirmation (`BLOCKED`):** Recovery fixes (Phases 01–05) are uncommitted/unpushed locally; Windows, Linux, and macOS CI runs have not yet executed on them.
3. **Local Rust & native Tauri Desktop builds (`BLOCKED`):** Host runs `rustc 1.94.1` (workspace lockfile includes `cargo-platform@0.3.5` requiring `1.97`) and lacks MSVC `link.exe` and signing keys. Desktop frontend Vite build alone does **not** prove native installers work.
4. **Live Supabase schema & RLS (`BLOCKED` / `NOT_CONFIGURED`):** `psql`, `docker`, and `supabase` CLI are not installed locally. Production schema must be inspected via `supabase/verification/production-readonly-audit.sql` and tested via `pnpm test:rls` on a disposable database before reconciling `supabase_migrations.schema_migrations`.
5. **Cloudflare Dashboard reconciliation (`BLOCKED`):** `ORBIT_LOCAL_ONLY` was `"true"` in earlier deploy, duplicate Dashboard variables triggered `cf deploy` conflict aborts, and `GITHUB_APP_PRIVATE_KEY` was missing from live runtime secrets.
6. **GitHub `/github/setup` ownership binding & sync worker (`NOT_IMPLEMENTED` / `BLOCKED`):** Server-side encrypted user-token vault (`orbit_private.github_credential_references`) and a deployed queue consumer polling `orbit_private.claim_github_sync_jobs()` are not yet live.
7. **HTTP security headers & edge rate limiting (`NOT_IMPLEMENTED`):** Global `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`, `Permissions-Policy`, and WAF rate limiting are not yet configured.
8. **Transitive `fflate` advisory (`FAILED`):** `pnpm audit --prod` reports 1 moderate vulnerability (`GHSA-px8p-9vwx-vf98`) via `vinext -> @vercel/og -> satori -> fflate`.
9. **Managed Cloud Workspaces, Orbit Studio PTY/Preview, Remote Builds & R2 (`DEFERRED`):** Ordinary Cloudflare Workers cannot run arbitrary Docker workloads. Public untrusted execution remains strictly disabled (`ORBIT_UNTRUSTED_EXECUTION_ENABLED="false"`).
10. **Paid Billing / Subscriptions (`DEFERRED`):** Schema (`0012`) and unit-tested engine exist, but live payment gateways and checkout remain disabled for the free launch.
11. **`vinext` ↔ Next.js `.next/types` DX conflict:** Running `pnpm typecheck` directly after `pnpm run cf:build` fails on stale `apps/web/.next/types/validator.ts` (`TS2305`); run `typecheck` before `cf:build` or remove `apps/web/.next/types`.
12. **CLI startup time (`1.42 s` avg on Windows):** Functional baseline; lazy imports / bundling optimization deferred.
