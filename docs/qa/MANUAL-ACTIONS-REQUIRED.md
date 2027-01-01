# QA — Manual Actions Required (Quick Checklist)

- [ ] Approve `git push origin main` to deploy Fix 04.2 + Fix 05 + Fix 06 + QA fixes
- [ ] Watch `.github/workflows/supabase-security.yml` pass on Ubuntu runner
- [ ] Apply `0016_github_encrypted_credentials.sql` & `0017_github_repository_authorization.sql` manually after review
- [ ] Set `ORBIT_TOKEN_ENCRYPTION_KEY` in Cloudflare Dashboard Secrets
- [ ] Rotate `GITHUB_APP_WEBHOOK_SECRET` & `Orbit Login` OAuth Client Secret (if not done)
- [ ] Clean up redundant Supabase Redirect URLs & GitHub App callback URL
- [ ] Verify Email/password login and Google OAuth login manually
- [ ] Execute `docs/recovery/FIX-05-PRODUCTION-VERIFICATION.md` using `orbit-test-project`
