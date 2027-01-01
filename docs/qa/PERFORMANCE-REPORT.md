# QA — Performance Report

- **Production TTFB samples (`https://orbit.lostgit.com`):**
  - Static/cached APIs (`/api/v1/health`, `/version`, `/releases`, `/github/status`): `34–38ms`
  - `/` HTML: `482ms`, `/login`: `665ms`, `/app`: `367ms`
  - `/api/v1/health/ready` (includes live Supabase RPC probe): `3515ms`
- **Next.js `16.5.3` Turbopack build:** `147/147` static pages compiled cleanly.
- **Formal Lighthouse scores (LCP, CLS, TBT, INP field data):** **UNVERIFIED** (Lighthouse CLI not executed in this run).
