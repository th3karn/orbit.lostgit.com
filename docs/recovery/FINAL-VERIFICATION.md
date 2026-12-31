# Orbit Final Verification Matrix (Phases 01–15)

Honest status labels: `VERIFIED`, `FAILED`, `BLOCKED`, `NOT_CONFIGURED`, `NOT_IMPLEMENTED`, `DEFERRED`.

## A. Orbit CLI & Local Core

| Feature                                             | Status       | Evidence / Notes                                                                                              |
| --------------------------------------------------- | ------------ | ------------------------------------------------------------------------------------------------------------- |
| Build, startup (`--version`), `--help`, `doctor`    | **VERIFIED** | `pnpm build:cli` exit `0`; `cli-binary.test.ts` passed (`3/3`)                                                |
| Project discovery, scanning & read-only analysis    | **VERIFIED** | `phase2-cli.test.ts` passed inside isolated `os.tmpdir()` fixtures                                            |
| Duplicate detection & logical vs physical reporting | **VERIFIED** | Unit suites green (`@orbit/duplicates`, `@orbit/storage`)                                                     |
| Shared `pnpm` store discovery & hard-link sharing   | **VERIFIED** | `store-sharing.test.ts` (`3/3`), `trusted-exec.test.ts` (`1/1`), `phase4-real-pnpm-migration.test.ts` (`1/1`) |
| Safe migration (`npm -> pnpm`) & rollback           | **VERIFIED** | Real local-registry integration test passed                                                                   |
| Safe cleanup, hibernation, wake & recovery          | **VERIFIED** | `phase3-cli.test.ts` passed (`os.tmpdir()` only)                                                              |
| Offline verification & interrupted-op recovery      | **VERIFIED** | `phase15-recovery-and-isolation.test.ts` passed                                                               |
| Root open-source `LICENSE`                          | **FAILED**   | Missing at repo root; holds `pnpm check:release`                                                              |
| Native Rust engine (`orbit-engine` binary)          | **BLOCKED**  | Local `rustc 1.94.1` < `1.97` + missing MSVC `link.exe`; verify on CI                                         |
| macOS & Linux CLI CI confirmation                   | **BLOCKED**  | Pending push of recovery commits                                                                              |

## B. Orbit Desktop (Tauri 2)

| Feature                                        | Status       | Evidence / Notes                                             |
| ---------------------------------------------- | ------------ | ------------------------------------------------------------ |
| Desktop frontend (Vite + React)                | **VERIFIED** | `pnpm build:desktop:frontend` exit `0`                       |
| Native Tauri build, installers & signing       | **BLOCKED**  | Missing Rust `1.97+`, MSVC `link.exe`, and code-signing keys |
| Live native engine IPC & OS tray/notifications | **BLOCKED**  | Requires native Tauri build on Windows/macOS/Linux runners   |

## C. Orbit Web (`orbit.lostgit.com`)

| Feature                                                      | Status              | Evidence / Notes                                                                             |
| ------------------------------------------------------------ | ------------------- | -------------------------------------------------------------------------------------------- |
| Homepage, docs, downloads, pricing, error/404                | **VERIFIED**        | `pnpm build:web` (`176` routes), `pnpm test:web:e2e` (`12/12`), local `workerd` preview      |
| Browser-local storage viewer (`/app/storage`)                | **VERIFIED**        | Tested offline in Playwright & `test:web:unit` (`3/3`)                                       |
| Cloudflare Workers bundle (`vinext`)                         | **VERIFIED**        | `pnpm run cf:build` exit `0` + local `workerd` smoke tests                                   |
| Live production deploy of Phase 02+ fixes                    | **BLOCKED**         | Awaiting Phase 01 CI + Dashboard reconciliation + approval                                   |
| Auth / orgs / dashboard with live Supabase                   | **NOT_CONFIGURED**  | Production `ORBIT_LOCAL_ONLY` was `"true"`; live DB audit pending                            |
| Global HTTP security headers (`_headers` / `next.config.ts`) | **NOT_IMPLEMENTED** | Missing `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`, `Permissions-Policy` |

## D. Orbit Cloud, Studio, Builds, Self-Host & Billing

| Feature                                         | Status                                     | Evidence / Notes                                                                   |
| ----------------------------------------------- | ------------------------------------------ | ---------------------------------------------------------------------------------- |
| Cloud contracts, orchestrator & admission guard | **VERIFIED** (unit) / **DEFERRED** (live)  | `check:cloud` (`8/8`); live Docker/microVM compute unavailable                     |
| Orbit Studio UI & workspace-agent contracts     | **VERIFIED** (unit) / **DEFERRED** (live)  | `check:studio` (`4/4`); live PTY/preview disabled (`UNAVAILABLE`)                  |
| Remote builds, DAG & local artifact storage     | **VERIFIED** (unit) / **DEFERRED** (live)  | `check:builds` (`8/8`); Cloudflare R2 **NOT_CONFIGURED**                           |
| Self-hosting contracts & CLI drill              | **VERIFIED** (unit) / **BLOCKED** (Docker) | `check:selfhost` (`5/5`); Docker/Caddy absent locally                              |
| Billing catalog, ledger & reconciliation        | **VERIFIED** (unit) / **DEFERRED** (live)  | `check:billing` (`9/9`); live payments intentionally disabled                      |
| GitHub App OAuth state, webhooks & worker logic | **VERIFIED** (unit) / **BLOCKED** (live)   | `check:github` (`14/14`) + `worker.test.ts` (`3/3`); live vault & consumer missing |
| Public untrusted code execution                 | **DEFERRED**                               | Strictly disabled (`ORBIT_UNTRUSTED_EXECUTION_ENABLED="false"`)                    |
