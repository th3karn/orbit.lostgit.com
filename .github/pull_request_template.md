## Summary

Briefly describe the change and link any relevant issue or ADR.

## Verification Checklist

- [ ] `pnpm format:check` passed
- [ ] `pnpm lint` passed
- [ ] `pnpm typecheck` passed
- [ ] `pnpm test` passed using isolated `os.tmpdir()` fixtures
- [ ] `pnpm build:cli` and `pnpm build:web` passed
- [ ] Read-only Phase 01 scanning guarantees preserved
