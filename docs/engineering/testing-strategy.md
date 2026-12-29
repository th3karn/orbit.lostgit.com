# Automated Testing Strategy

## Testing Layers

1. **Unit Tests (`test:unit`)**: Pure logic across `@orbit/types`, `@orbit/storage`, `@orbit/cache`, `@orbit/dependencies`, and `@orbit/scanner` using isolated `os.tmpdir()` fixtures cleaned up in `afterEach`.
2. **Integration Tests (`test:integration`)**: Cross-package `OrbitEngine` workflows and subprocess execution of the compiled `apps/cli/dist/bin.js` binary (`tests/integration/`).
3. **Browser E2E & Responsive Tests (`test:e2e`)**: Playwright checks against built `apps/web` verifying routes, theme switching, copy buttons, API JSON endpoints, zero hydration/console errors, and horizontal overflow checks across viewports from `360x800` to `1920x1080`.
4. **Native Rust Tests (`rust:test`, `rust:fmt`, `rust:clippy`)**: Cargo tests and lints for `crates/orbit-*` (contingent on host MSVC/GCC/Clang linker availability).
