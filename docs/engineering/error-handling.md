# Structured Error Handling & Logging Standard

Orbit uses structured domain errors (`OrbitError` in `@orbit/types`) with canonical machine codes:

- `INVALID_ARGUMENT` / `INVALID_CONFIGURATION`
- `PATH_NOT_FOUND` / `PATH_NOT_DIRECTORY` / `PERMISSION_DENIED`
- `INVALID_MANIFEST` / `MANIFEST_TOO_LARGE`
- `FILESYSTEM_ERROR` / `UNSUPPORTED_PLATFORM`
- `SCAN_CANCELLED` / `PARTIAL_SCAN`
- `MEASUREMENT_UNAVAILABLE` / `PACKAGE_MANAGER_CONFLICT`
- `UNEXPECTED_ERROR`

## Stream Separation Rules

1. **CLI `stdout`**: Reserved strictly for command results (tables or machine-readable JSON).
2. **CLI `stderr`**: Reserved for progress indicators, warnings, and formatted errors.
3. **Redaction**: `@orbit/logger` redacts sensitive keys (`secret`, `token`, `password`, `apiKey`, `auth`) before emitting log records.
4. **Sanitization**: Terminal presentation sanitizes ANSI/control characters embedded inside untrusted repository names or paths.
