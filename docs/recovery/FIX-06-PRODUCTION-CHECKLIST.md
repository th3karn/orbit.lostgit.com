# Fix 06 — Production Verification Checklist

Run manually after explicitly approving push + Cloudflare Workers deployment:

1. Visit `/app` signed in → confirm real metrics load (no `"unavailable"` errors), setup checklist renders accurately, and sidebar collapse persists across reload.
2. Visit `/app/organizations` → create a test organization → verify it appears immediately and persists on refresh.
3. Visit `/app/teams` → create a team inside that organization → verify search/filter works.
4. Visit `/app/notifications` → confirm unread badge in header matches inbox count.
5. Visit `/app/activity` → verify real `audit_logs` events appear (e.g., `profile.updated`).
6. Visit `/app/settings/tokens` → mint a short-lived test token → copy once → reload page and confirm plaintext is gone → revoke token.
7. Visit `/app/settings/devices` → confirm empty or real device list loads cleanly.
8. Resize viewport across 360px / 768px / 1440px → confirm mobile drawer works and no horizontal overflow occurs.
9. Click Sign out → confirm redirect to `/login` and `/api/v1/me` returns `UNAUTHENTICATED`.
