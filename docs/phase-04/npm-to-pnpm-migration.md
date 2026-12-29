# `npm -> pnpm` Migration Engine (`@orbit/migration`)

Automated migration targets `npm -> pnpm` first. Yarn Classic/Modern are flagged `MANUAL_REVIEW_REQUIRED` and Bun/unknown are flagged `UNSUPPORTED`.

Compatibility analysis inspects manifests, lockfiles, workspaces, `.pnpmfile.cjs`, `.npmrc` custom/private registries, `file:`/`git:` deps, `overrides`, native addons (`sharp`, `prisma`, `bcrypt`, `sqlite3`, `esbuild`, etc.), postinstall scripts, Dockerfiles/CI configs, and framework-specific caveats.
