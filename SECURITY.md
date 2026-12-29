# Security Policy

## Reporting a Vulnerability

If you discover a security issue in Orbit (such as unsafe symlink traversal, unintended filesystem access, command injection, or credential exposure), please report it privately to LostGit Solutions (`security@lostgit.com`) rather than opening a public issue.

## Security Boundaries

- Orbit `scan`, `stats`, `doctor`, `analyze`, `clean` (default dry-run), and `sleep` (default dry-run) perform read-only analysis unless an explicit `--confirm <planId>` execution authorization is provided.
- Orbit does not execute `package.json` scripts or project-local binaries during scanning, planning, default dependency restoration, installation, or migration (`--ignore-scripts` / `--ignore-pnpmfile` / `YARN_ENABLE_SCRIPTS=0` defaults); `orbit dev` requires explicit `--trust-scripts`.
- Package manager subprocesses resolve trusted global executables directly (`pnpm.exe`, `node.exe <npm-cli.js>`, or POSIX binaries) with `shell: false`, sanitized environment variables (stripping `NODE_PATH` and ambient secret tokens), credential output redaction, and strict package specifier validation against option/shell injection.
- Orbit checks every ancestor directory via non-following `lstat` before quarantine, migration backup, or removal and never reads `.env` contents into hibernation manifests, migration staging directories, or reports.
- `apps/web` remains strictly read-only and never gains filesystem deletion, installation, or migration endpoints; future Orbit Cloud execution must occur inside isolated sandboxes outside Next.js request handlers.
