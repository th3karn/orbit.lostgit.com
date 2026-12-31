# Orbit Security Verification Summary

## 1. Supply-Chain Audit (`pnpm audit --prod`)

- **Exit Code:** `1` (**1 moderate vulnerability found**)
- **Package:** `fflate` (`>=0.7.0 <0.7.5`, patched in `>=0.7.5`)
- **Advisory:** `GHSA-px8p-9vwx-vf98` — `unzipSync` can enter an infinite loop when parsing malformed ZIP64 archives.
- **Path:** `apps/web -> @vinext/cloudflare -> vinext -> @vercel/og -> satori -> fflate` (transitive image/OG-generation dependency, not directly invoked on user uploads).
- **Action required:** Upgrade `vinext` / override `fflate >=0.7.5` after compatibility check before claiming zero advisories.

## 2. Verified Controls

- **Authentication & RBAC:** `OWNER`/`ADMIN`/`MEMBER`/`VIEWER` matrix, `AAL2` MFA requirement, and suspended-user denial verified by `@orbit/auth` (`11/11`).
- **Database Hardening (`0014`):** Static audit (`migrations-static-audit.test.ts` `8/8`) confirms zero duplicate migrations, `orbit_private` unexposed in `supabase/config.toml`, zero direct `.schema("orbit_private")` calls in `apps/web/src`, `set search_path = ''` on every executable `SECURITY DEFINER` function, RLS enabled on every `orbit_private` table, non-recursive workspace helpers, protected column guards, sole-owner row locking, and `service_role`-only operator/PAT/GitHub RPCs.
- **GitHub & Webhook Security:** Raw-body HMAC-SHA256 verification, `Content-Length <= 2 MiB` pre-check, single-use OAuth state bound to user + cookie + `p_install` operation, strict PEM normalization without secret logging, and fail-closed `503` on missing DB (`@orbit/github` `12/12`).
- **Filesystem & Subprocess Safety:** Non-following `lstat` traversal, Windows junction/reparse-point refusal, case-folded containment validation, `path.isAbsolute` filtering, `/node_modules/.bin` blocking, and `AbortSignal` cancellation.
- **Secret Hygiene:** Zero `NEXT_PUBLIC_*` secret leaks in `apps/web/src`; `observability.redactQueryString: true` enabled in `cloudflare.config.ts`.
- **Execution Safety:** `ORBIT_UNTRUSTED_EXECUTION_ENABLED="false"` and `ORBIT_PUBLIC_REGISTRATION_ENABLED="false"` enforced.

## 3. Open Security Gaps (Require Remediation or Live Verification)

1. **Missing global HTTP security headers:** Neither `apps/web/next.config.ts`, `apps/web/src/proxy.ts`, nor `apps/web/public/_headers` sets `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`, or `Permissions-Policy` globally.
2. **Moderate transitive advisory:** `fflate <0.7.5` (`GHSA-px8p-9vwx-vf98`).
3. **Live RLS & concurrency tests pending:** `pnpm test:rls` exited `2` (no `psql`/Docker locally).
4. **Rate limiting:** No distributed edge rate-limiter (e.g., Cloudflare WAF / Turnstile) verified on public endpoints yet.
5. **Previously exposed credential:** Rotate `SUPABASE_SERVICE_ROLE_KEY` if ever visible in screenshots/logs.
6. **GitHub credential vault:** Encrypted user-token storage for `/github/setup` ownership sync is not yet implemented.
