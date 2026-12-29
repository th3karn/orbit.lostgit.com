# Phase 04 Security Model

- Trusted global executable resolution (`resolveTrustedBackendExecutable`) ignores `./node_modules/.bin` and avoids `shell: true` command execution.
- Windows prefers native `pnpm.exe` or `node.exe <npm-cli.js>` over `.cmd`/`.ps1` shims.
- Untrusted lifecycle scripts and `.pnpmfile.cjs` hooks remain disabled by default (`--ignore-scripts --ignore-pnpmfile`).
- Subprocess environments strip `NODE_PATH` and sensitive credential tokens unless explicitly requested.
- Output logs redact `_authToken`, `Bearer`, `ghp_`, `npm_`, and basic-auth URLs.
- Package specifiers are validated against option/shell injection before argv construction.
- Shared store files are never mutated, chmodded, or pruned automatically.
