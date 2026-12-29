# Development Environment & Dependency Compatibility

This document records the observed environment during Phase 01 verification, selected package versions, compatibility constraints, and missing native prerequisites.

## Host Environment Audited

| Tool / Platform              | Observed Version / Value                       | Notes                                                             |
| ---------------------------- | ---------------------------------------------- | ----------------------------------------------------------------- |
| Operating System             | Windows 11 (`win32` / `Windows_NT 10.0.26300`) | Target priority #1                                                |
| Architecture                 | `x64`                                          | `x86_64-pc-windows-msvc` host                                     |
| Node.js                      | `v26.7.0`                                      | `engines.node` supports `>=20.18.0` LTS                           |
| npm                          | `11.19.0`                                      | Global toolchain available                                        |
| pnpm                         | `12.31.0`                                      | Pinned via `packageManager: "pnpm@12.31.0"`                       |
| Git                          | `git version 2.46.2.windows.1`                 | Available                                                         |
| Rust (`rustc`)               | `rustc 1.94.1` (`2026-03-25`)                  | Active default `stable-x86_64-pc-windows-msvc`                    |
| Cargo                        | `cargo 1.94.1` (`2026-03-24`)                  | Resolved `Cargo.lock` (`379` packages)                            |
| Rustfmt / Clippy             | Installed (`rustfmt`, `clippy`)                | `cargo fmt` runs cleanly locally                                  |
| Yarn / Bun                   | Missing locally                                | Treated as optional; covered via fixture tests                    |
| WebView2 Runtime             | `159.0.4402.78`                                | Present on host                                                   |
| Browsers (for E2E)           | Chrome & Microsoft Edge                        | Available locally for Playwright                                  |
| MSVC C++ Linker (`link.exe`) | **Missing**                                    | `Microsoft.VisualStudio.Component.VC.Tools.x86.x64` not installed |

## Selected Package Versions & Compatibility Decisions

- **TypeScript (`^5.9.3`)**: Selected `5.9.x` instead of `7.1.2` because `eslint-config-next@16.5.3` and `typescript-eslint@8.56.0+` declare peer compatibility `typescript: ">=4.8.4 <6.1.0"`.
- **ESLint (`^9.39.5`)**: Selected ESLint `9.x` instead of `10.x` because `eslint-plugin-react@7.37.x` (bundled via `eslint-config-next`) declares peer support `^3 || ^4 || ^5 || ^6 || ^7 || ^8 || ^9.7`.
- **Next.js (`^16.5.3`) & React (`^19.3.1`)**: Compatible App Router + React 19 stack; `@orbit/web` uses `eslint-config-next/core-web-vitals` and `eslint-config-next/typescript` flat configs directly.
- **Tailwind CSS (`^4.3.5`) & `@tailwindcss/postcss` (`^4.3.5`)**: Shared across `@orbit/web` and `@orbit/desktop` consuming `@orbit/ui/tokens.css`.
- **Zod (`^4.3.5`)**: Used at boundary validation in `@orbit/types` and `@orbit/config`; `@orbit/types` exports explicit TypeScript interfaces alongside schemas so downstream packages do not require `zod` installed solely to resolve `.d.ts` files under strict `pnpm` isolation.
- **Vitest (`^5.1.2`) + Vite (`^8.0.0`, resolved `8.4.6`)**: Mutually compatible (`vitest@5.1.2` supports `vite@^6.4.0 || ^7.0.0 || ^8.0.0`). Root config uses `.mts` (`vitest.config.mts`) for native ESM loading.
- **Tauri (`^2.10.1`)**: `@tauri-apps/api` and `@tauri-apps/cli` pinned on v2; native Rust compilation requires MSVC C++ Build Tools on Windows (`link.exe`).
- **Playwright (`^1.51.1` / `1.66.1`)**: Configured to reuse local Chrome/Edge channels or downloaded Chromium in CI without forcing massive local binaries when system browsers exist.

## Known Environment Caveats

1. **Global `NODE_ENV=development`**: If `NODE_ENV=development` is set globally in the Windows shell, Next.js 16 refuses `next build` unless cleared (`Remove-Item Env:NODE_ENV -ErrorAction SilentlyContinue`).
2. **MSVC Linker Missing**: `cargo fmt --all --check` succeeds locally, while `cargo check`, `cargo clippy`, `cargo test`, and `tauri build` fail at proc-macro / build-script linking on `x86_64-pc-windows-msvc` until Visual Studio Build Tools (`Desktop development with C++`) is installed.
