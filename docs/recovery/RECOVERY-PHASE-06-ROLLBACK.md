# Recovery Phase 06 — Rollback Procedure

Application rollback and database schema rollback are **separate** operations. Never reset the production database to roll back a web deployment.

## 1. Cloudflare Worker Rollback

1. Open Cloudflare Dashboard → **Workers & Pages** → **`orbit-lostgit-com`** → **Deployments**.
2. Locate the last known-good version (record its version ID before each deploy).
3. Click **Rollback** to restore traffic immediately without rebuilding.
4. To prevent the next push from redeploying a bad commit, run:
   ```powershell
   git revert <bad-commit-sha>
   git push origin main
   ```

## 2. Database Safety

- Never execute `supabase db reset` or destructive `DROP TABLE` / `TRUNCATE` on production.
- Roll forward using a new additive corrective migration (`0015_*.sql`).

## 3. Emergency Safety Gates

Keep these flags `false` in `apps/web/cloudflare.config.ts`:

- `ORBIT_PUBLIC_REGISTRATION_ENABLED="false"`
- `ORBIT_UNTRUSTED_EXECUTION_ENABLED="false"`
