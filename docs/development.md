# Development Guide

## Prerequisites

- **Node.js**: Supported LTS (`>= 20.18.0`)
- **pnpm**: `>= 10.0.0` (root `package.json` pins `pnpm@12.31.0`)
- **Optional**: Rust + Cargo (`>= 1.80`) and Tauri 2 OS dependencies for desktop native builds

## Common Commands

```bash
pnpm install
pnpm build:cli
pnpm orbit doctor
pnpm orbit scan .
pnpm orbit stats .
pnpm dev:web
pnpm dev:desktop
pnpm lint
pnpm typecheck
pnpm test
pnpm format:check
pnpm rust:check
pnpm rust:test
```

## Notes for Contributors

- Keep `@orbit/config` browser-safe by importing Node filesystem helpers from `@orbit/config/node`.
- Never test against personal production folders; use temporary directories in `os.tmpdir()`.
- If `NODE_ENV=development` is set globally in your shell environment on Windows, unset it before running `pnpm build:web` (`Remove-Item Env:NODE_ENV -ErrorAction SilentlyContinue`), as Next.js 16 enforces standard `NODE_ENV` handling during `next build`.
