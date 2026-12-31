# Recovery Phase 08 — Desktop Release Engineering Audit

**Date:** 2026-12-31  
**App:** `Orbit` (`com.lostgit.orbit`, Tauri 2)  
**Configured Version:** `0.6.0` ([`apps/desktop/src-tauri/tauri.conf.json`](file:///c:/Users/HP%20OC/Desktop/orbit.lostgit.com/apps/desktop/src-tauri/tauri.conf.json))  
**Configured Targets:** `["nsis", "msi", "dmg", "appimage", "deb"]`  
**Gate 08-H Verdict:** `BLOCKED` (frontend builds; native installer builds, OS signing, and end-to-end installer testing are unverified)

## 1. Security Boundary Audit

- **Tauri CSP:** Configured strictly (`default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:`).
- **Tauri Capabilities ([`default.json`](file:///c:/Users/HP%20OC/Desktop/orbit.lostgit.com/apps/desktop/src-tauri/capabilities/default.json)):** Minimal (`["core:default"]` only; zero unrestricted shell or broad filesystem permissions).
- **Browser bundle isolation:** No Node.js `fs`/`path` imports permitted in `apps/desktop/src/`.

## 2. Signing, Packaging & Host Gaps

| Item                                                                    | Status                           | Evidence / Reason                                                                        |
| ----------------------------------------------------------------------- | -------------------------------- | ---------------------------------------------------------------------------------------- |
| Desktop frontend (`pnpm build:desktop:frontend`)                        | Verified (earlier Phase 06 pass) | Vite build succeeds                                                                      |
| Native Rust / Tauri compilation locally                                 | `BLOCKED`                        | Host has `rustc 1.94.1` (< `cargo-platform@0.3.5` MSRV `1.97`) and lacks MSVC `link.exe` |
| Native CI Rust checks (`orbit-engine` workspace)                        | Passed on `51e3374`              | Windows, Linux, and macOS Rust jobs passed                                               |
| Native installer artifacts (`.msi`/`.exe`/`.dmg`/`.AppImage`/`.deb`)    | `BLOCKED`                        | No tested installer artifacts or checksums produced yet                                  |
| Code signing (Windows Authenticode / macOS Developer ID + Notarization) | **UNSIGNED**                     | Zero signing configuration/certificates present in `tauri.conf.json` or repo             |
| Auto-updater                                                            | Not configured                   | No signed update manifest/endpoint verified                                              |

## 3. Distribution Guidance

- **Never claim unsigned installers are signed.**
- **Do not advise users to bypass Windows SmartScreen or macOS Gatekeeper.**
- Keep Desktop installers outside any trusted-signing public release scope until built, smoke-tested (install, launch, scan, upgrade, uninstall), checksummed (SHA-256), and either signed or explicitly released as clearly labeled unsigned developer previews with owner approval.
