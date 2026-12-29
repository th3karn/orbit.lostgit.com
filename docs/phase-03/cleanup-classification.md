# Cleanup Candidate Classification

Orbit classifies workspace entries using verified project manifests and filesystem attributes rather than folder names alone (`packages/cleanup/src/classification/classifier.ts`).

| Category                  | Examples                                                                 | Default Eligibility                                                         | Risk                            |
| ------------------------- | ------------------------------------------------------------------------ | --------------------------------------------------------------------------- | ------------------------------- |
| **A — Dependencies**      | `node_modules`                                                           | Eligible only with verified manifest + valid lockfile + unprotected project | `LOW_RISK` / `REVIEW_REQUIRED`  |
| **B — Framework Caches**  | `.next/cache`, `.turbo`, `.parcel-cache`, `.vite`, `node_modules/.cache` | Eligible when cache evidence matches project                                | `LOW_RISK`                      |
| **C — Build Outputs**     | `.next`, `dist`, `build`, `out`, `coverage`, `.nuxt`, `.output`          | Excluded by default; requires `--build-outputs` opt-in & review             | `REVIEW_REQUIRED` / `HIGH_RISK` |
| **D — Package Stores**    | `.pnpm-store`, `.npm`, global Yarn/Bun caches                            | Permanently excluded from cleanup                                           | `PROTECTED`                     |
| **E — Protected Content** | `src`, `app`, `pages`, `package.json`, lockfiles, `.env*`, `.git`, DBs   | Strictly blocked                                                            | `PROTECTED`                     |
| **F — Unknown**           | Unrecognized directories                                                 | Left untouched                                                              | `UNSUPPORTED`                   |

## Overlap & Nested Deduction

If both `.next` (build output) and `.next/cache` (framework cache) are evaluated inside one plan, child paths nested inside an already included parent candidate are excluded cleanly so `totalEligibleLogicalBytes` is never double-counted.
