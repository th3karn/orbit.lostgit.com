# QA — Accessibility Report

Automated WCAG 2.2 AA baseline checks run in headless Chromium on `/`, `/doc`, `/login`, `/app`, `/app/storage`, `/app/organizations`:

- `<html lang>` present on all routes: **PASS**
- Single semantic `<h1>` on all routes (after fixing `QA-002` on `/login`): **PASS**
- All `<img>` tags include `alt`: **PASS**
- Zero unnamed `<button>` elements: **PASS**
- **Manual screen-reader (NVDA/VoiceOver), full color-contrast audit, and keyboard focus-trap verification:** **UNVERIFIED**
