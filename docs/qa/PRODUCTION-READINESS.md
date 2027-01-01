# QA — Production Readiness & Manual Actions

## Production Readiness Checklist

- **Live website (`44/44` pages, `26/26` APIs, `6/6` security headers):** **PASS**
- **Public registration & untrusted execution disabled:** **PASS**
- **SEO (`robots.txt`, `sitemap.xml` excludes `/app` private routes):** **PASS**
- **Cloudflare Workers build (`cf:build`):** **PASS**

## Manual Actions Required

1. Review and explicitly approve pushing the local commits on `main` (never auto-pushed).
2. Review & apply `0016_github_encrypted_credentials.sql` and `0017_github_repository_authorization.sql` in Supabase SQL Editor (**do NOT rerun `0001`–`0015`**).
3. Add `ORBIT_TOKEN_ENCRYPTION_KEY` as a Cloudflare Dashboard Secret (and `.env.local` for local GitHub App testing).
4. Remove `https://hswgyiyeewjcedmzxxei.supabase.co/auth/v1/callback` from `orbit-by-lostgit` GitHub App settings.
5. Confirm rotation of previously exposed `GITHUB_APP_WEBHOOK_SECRET` and `Orbit Login` OAuth Client Secret.
6. Run `.github/workflows/supabase-security.yml` on GitHub Actions after pushing.
7. Run live test against `orbit-test-project` per `docs/recovery/FIX-05-PRODUCTION-VERIFICATION.md`.
8. Schedule `@orbit/github-sync` Worker Cron Trigger.
