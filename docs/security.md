# Security Architecture

## Phase 1 Threat Model & Mitigations

1. **Untrusted Repository Contents**:
   - `package.json` files are parsed strictly with `JSON.parse`; lifecycle scripts (`preinstall`, `postinstall`) are never executed.
   - `pnpm-workspace.yaml` is parsed via safe string scanning without evaluating arbitrary YAML constructors.
   - Project-local `./node_modules/.bin` executables are never invoked during `orbit doctor` or `orbit scan`.
2. **Filesystem Traversal Safety**:
   - Symlinks and Windows NTFS junctions are skipped by default (`followSymlinks: false`).
   - Canonical `realpath` tracking prevents directory traversal cycles.
   - `.env` and secret files are never opened or read.
3. **Desktop & Web Isolation**:
   - `apps/desktop` uses minimal Tauri capabilities (`core:default`) without broad `fs:*` or `shell:*` permissions.
   - `apps/web` never executes imported repository code inside Next.js server handlers.
   - `@orbit/logger` redacts sensitive keys (`secret`, `token`, `password`, `apiKey`, `auth`) before emitting logs.
