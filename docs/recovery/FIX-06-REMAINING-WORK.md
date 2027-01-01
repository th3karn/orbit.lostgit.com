# Fix 06 — Remaining Work & Explicit Non-Goals

Items intentionally deferred to keep Fix 06 safe, clean, and scoped:

- **Advanced Organization Member/Invitation UI** (API endpoints already exist at `/api/v1/organizations/[id]/members` and `/invitations`): role change dropdowns, invite form, suspension, and ownership transfer modals.
- **Organization Avatar Upload UI** (bucket `organization-assets` policies already hardened in `0014`).
- **Workspace Creation & Project Archive/Rename Controls** (remote container execution remains disabled until Fix 07).
- **Rich Appearance/Notification/Data Export Forms** under `/app/settings/[section]` (API contracts already live at `/api/v1/me/preferences`, `/api/v1/account/export`, `/api/v1/account/deletion-request`).
- **Full Live Playwright E2E with Authenticated Seeded Staging Account** (current CI Playwright covers unauthenticated public, doc, and dashboard shells).
- **Fix 05 Live Prerequisites:** Applying `0016` & `0017`, configuring `ORBIT_TOKEN_ENCRYPTION_KEY`, and scheduling the `@orbit/github-sync` Worker Cron Trigger.
