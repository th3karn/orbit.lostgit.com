# Fault Injection & Crash Safety Validation

`@orbit/recovery` provides a test-only `FaultInjector` callback (never exposed on CLI flags or public HTTP APIs) exercising 12 failure boundaries:

1. `before-journal-persist`
2. `after-journal-persist`
3. `before-candidate-validation`
4. `after-candidate-validation`
5. `before-quarantine-rename`
6. `after-quarantine-rename`
7. `before-verification`
8. `after-verification`
9. `before-db-commit`
10. `during-restoration`
11. `during-permanent-purge`
12. `during-cancellation`

Every fault test verifies zero silent corruption, accurate transition to `FAILED` or `RECOVERY_REQUIRED`, and idempotent reconciliation via `reconcileInterruptedOperations`.
