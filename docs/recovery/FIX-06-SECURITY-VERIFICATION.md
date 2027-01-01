# Fix 06 — Security Verification Summary

## Guarantees Verified in Code

- **Zero `service_role` bypasses in dashboard pages:** All user-facing overview metrics, organizations, teams, projects, notifications, activity, devices, and GitHub dashboard reads execute via `createOrbitServerClient()` under PostgreSQL RLS.
- **No secret persistence in browser storage:** Only the UI sidebar collapse boolean (`orbit.sidebar.collapsed`) is stored in `localStorage`.
- **One-time PAT display:** `TokensManager` displays newly minted `orb_pat_` plaintext once in component state and never fetches or stores plaintext tokens or hashes.
- **Capability-based honesty:** Zero fake metrics or placeholder `"Run"`/`"Deploy"` buttons; remote container execution remains disabled (`ORBIT_UNTRUSTED_EXECUTION_ENABLED=false`).
- **Safe offline/unauthenticated fallbacks:** Signed-out users see explicit sign-in prompts with zero private data leakage and zero 500 errors.

## Remaining Security Verifications

- Run `.github/workflows/supabase-security.yml` on GitHub Actions to execute the full multi-account RLS, storage, and GitHub isolation SQL suites on disposable PostgreSQL.
- Verify CSRF/origin headers and live rate limiting before enabling `ORBIT_PUBLIC_REGISTRATION_ENABLED=true`.
