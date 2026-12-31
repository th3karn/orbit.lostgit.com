# Recovery Phase 08 — Security & Supply-Chain Audit

**Date:** 2026-12-31  
**Baseline Commit:** `51e3374d85fecff96772f30cd6168bc3cb4dff11` (+ local Phase 06–08 working tree)  
**Gate 08-C / 08-D Verdict:** `BLOCKED` (transitive advisories unresolved; live headers/CSP not yet tested on deployed Worker; `cargo-audit` / `gitleaks` / `syft` unavailable locally)

## 1. Secret Scanning & Tracked Files

- `git ls-files` matched **only** example templates: `.env.example`, `apps/web/.env.example`, `infra/self-host/.env.selfhost.example`. No `.env.local`, `.pem`, `.key`, `.p12`, or `.pfx` files are tracked.
- `git grep` scan for AWS keys (`AKIA*`), GitHub tokens (`gh[pousr]_*`, `github_pat_*`), and PEM private keys across tracked non-test source files returned **0 matches** (exit `1`).
- **Limitation:** Dedicated secret scanner `gitleaks` is **not installed** on this host; full git-history scanning remains recommended before public launch.

## 2. JavaScript / TypeScript Dependency Advisories (`pnpm audit`)

| Advisory              | Package  | Vulnerable Range  | Patched    | Severity     | Scope                                                                                                              | Reachability                                                                        | Remediation                                                                                                                            |
| --------------------- | -------- | ----------------- | ---------- | ------------ | ------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `GHSA-px8p-9vwx-vf98` | `fflate` | `>=0.7.0 <0.7.5`  | `>=0.7.5`  | **moderate** | **prod** (`apps__web>@vinext/cloudflare>vinext>@vercel/og>satori>fflate` & `@shuding/opentype.js>fflate`, 4 paths) | Low unless untrusted ZIP64 archives are passed to `@vercel/og` font/archive parsing | Track upstream `satori`/`@vercel/og`/`vinext` upgrade; evaluate `pnpm.overrides` after regression testing (do not force blind upgrade) |
| `GHSA-rx28-c24h-x234` | `ws`     | `>=8.0.0 <8.23.2` | `>=8.23.2` | **high**     | **dev/build-only** (`@cloudflare/vite-plugin -> miniflare -> ws`, 10 paths)                                        | Not bundled into Cloudflare Workers runtime                                         | Update `@cloudflare/vite-plugin` / `miniflare` when compatible release is available                                                    |
| `GHSA-w7p6-25gg-jppr` | `ws`     | `>=8.0.0 <8.23.2` | `>=8.23.2` | **high**     | **dev/build-only** (same)                                                                                          | Not bundled into Workers runtime                                                    | Same as above                                                                                                                          |
| `GHSA-8862-65x6-997w` | `ws`     | `>=8.0.0 <8.23.4` | `>=8.23.4` | **high**     | **dev/build-only** (same)                                                                                          | Not bundled into Workers runtime                                                    | Same as above                                                                                                                          |
| `GHSA-25qv-j4h4-x525` | `ws`     | `>=8.0.0 <8.23.4` | `>=8.23.4` | **high**     | **dev/build-only** (same)                                                                                          | Not bundled into Workers runtime                                                    | Same as above                                                                                                                          |

- `pnpm audit --prod`: exit `1` (`1 moderate`).
- `pnpm audit`: exit `1` (`1 moderate | 4 high`).

## 3. Rust Supply-Chain & SBOM Tooling

- `cargo-audit`, `syft`, and `cdxgen` are **not installed** on this host. Rust dependency audit and formal CycloneDX/SPDX SBOM generation remain `BLOCKED` until executed on CI or a runner with those tools.

## 4. HTTP Security Headers Hardening (Implemented Locally in Phase 08)

Added consistent baseline headers across **three layers** to cover Next.js Node hosting, Cloudflare Workers SSR/API responses, and Cloudflare static assets:

- [`apps/web/next.config.ts`](file:///c:/Users/HP%20OC/Desktop/orbit.lostgit.com/apps/web/next.config.ts) (`headers()`)
- [`apps/web/src/proxy.ts`](file:///c:/Users/HP%20OC/Desktop/orbit.lostgit.com/apps/web/src/proxy.ts) (`applySecurityHeaders()`)
- [`apps/web/public/_headers`](file:///c:/Users/HP%20OC/Desktop/orbit.lostgit.com/apps/web/public/_headers)

Headers applied:

- `X-Content-Type-Options: nosniff`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `X-Frame-Options: DENY`
- `Permissions-Policy: camera=(), microphone=(), geolocation=()`
- `Strict-Transport-Security: max-age=31536000` (**no** `includeSubDomains` and **no** `preload`, pending owner review of all `lostgit.com` subdomains)
- `Content-Security-Policy-Report-Only: default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; font-src 'self' data:; connect-src 'self' https://*.supabase.co wss://*.supabase.co https://api.github.com; frame-ancestors 'none'; base-uri 'self'; form-action 'self' https://github.com`

**Note:** CSP is intentionally `Report-Only` until verified live against Supabase Auth, GitHub OAuth, and Next.js hydration on `https://orbit.lostgit.com`.
