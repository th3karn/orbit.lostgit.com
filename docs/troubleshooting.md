# Orbit Troubleshooting Guide

Covers known build, CI, database, GitHub App, and Cloudflare Workers issues for Orbit (`orbit.lostgit.com`).

## 1. Rust Compilation & Clippy

- **`linker 'link.exe' not found` on Windows:** Local Rust compilation requires Visual Studio Build Tools with the **Desktop development with C++** workload (providing MSVC `link.exe`). Until installed, run `cargo fmt --all --check` locally and rely on GitHub Actions `rust-checks` matrix (`ubuntu-latest`, `windows-latest`, `macos-latest`).
- **`CreateFileW` unresolved import in `orbit-filesystem`:** Fixed by adding `Win32_Security` to `windows-sys` features in `crates/orbit-filesystem/Cargo.toml`.
- **`unused_variables: is_cloud_placeholder` / `needless_return` on Linux & macOS:** Fixed in `crates/orbit-filesystem/src/lib.rs` (scoped `is_cloud_placeholder` with `#[cfg(windows)]` and removed Unix tail `return`) and `crates/orbit-platform/src/lib.rs`.

## 2. `pnpm 12` & Shared Store Discovery

- **`store-sharing.test.ts` fails to locate `pnpm`:** Orbit intentionally blocks project-local `./node_modules/.bin` shims and relative `PATH` entries. Ensure a real global `pnpm` installation root (for example `PNPM_HOME`, `COREPACK_HOME`, or CI's `$RUNNER_TEMP/orbit-pnpm`) is on `PATH`.
- **Entry points supported:** `pnpm.exe` (Windows), `pnpm` (Unix global symlink/binary), `pnpm.mjs` (`pnpm 12`), and `pnpm.cjs`.

## 3. Supabase Private Schema & GitHub RPCs

- **Direct `.schema("orbit_private")` PostgREST errors:** `supabase/config.toml` intentionally exposes only `["public", "storage"]`. Do **not** add `orbit_private` to exposed schemas.
  - GitHub OAuth state and webhook persistence use `supabase/migrations/0013_github_private_rpc.sql` (`service_role`-only `SECURITY DEFINER` RPCs with `set search_path = ''`).
  - Test migration `0013` against a disposable database before production:
    ```bash
    psql "$DISPOSABLE_DB_URL" -v ON_ERROR_STOP=1 -f supabase/verification/0013_github_private_rpc.sql
    ```
  - **Known P2 follow-up:** `apps/web/src/app/api/v1/tokens/route.ts` still calls `.schema("orbit_private").from("personal_access_tokens")` directly and should receive an equivalent `service_role`-only RPC migration before enabling PAT APIs.

## 4. GitHub Webhooks & OAuth Callbacks

- **Webhook returns `503 SERVICE_UNAVAILABLE`:** Expected whenever `SUPABASE_SECRET_KEY`, GitHub App secrets, or `orbit_github_enqueue_webhook` RPC is missing/failing. Orbit never returns `202 queued: true` without durable transaction commit.
- **Failed webhook redelivery:** GitHub does not automatically retry all failed webhook deliveries indefinitely. After restoring database availability, redeliver failed deliveries from **GitHub App Settings → Advanced → Recent Deliveries**.
- **OAuth callback redirects with `?status=invalid_state` / `already_consumed` / `expired_state`:** States are single-use, expire in 10 minutes, bind to the authenticated user and `orbit_gh_oauth_state` cookie, and separate `install_app` (`/github/setup`) from account authorization (`/github/callback`).
- **Never trust `?installation_id=` alone:** `/github/setup` requires a valid single-use `install_app` state and authenticated session; live ownership sync requires configured GitHub App credentials and encrypted credential storage.

## 5. Cloudflare Workers (`vinext`)

- **`ERR_PNPM_IGNORED_BUILDS` for `workerd`:** Ensure `pnpm-workspace.yaml` allows both `esbuild: true` and `workerd: true`.
- **Missing `@orbit/*` `dist` files:** Run `pnpm run cf:build` (which executes `pnpm run cf:deps` first) rather than calling `vite build` directly.
- **Secrets exposed in browser or logs:** Never prefix secrets with `NEXT_PUBLIC_`. Store `SUPABASE_SECRET_KEY`, `GITHUB_APP_CLIENT_SECRET`, `GITHUB_APP_PRIVATE_KEY`, and `GITHUB_APP_WEBHOOK_SECRET` strictly as **Secrets** under Cloudflare Workers runtime settings. If any key was ever exposed, rotate it immediately in Supabase / GitHub.
- **Rollback:** In Cloudflare Dashboard → **Workers & Pages** → **`orbit-lostgit-com`** → **Deployments**, roll back to the last known-good version, or revert the commit on `main`.
