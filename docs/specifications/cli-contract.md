# CLI Contract Specification (`orbit`)

## Exit Codes

| Code  | Meaning                                                                                              |
| ----- | ---------------------------------------------------------------------------------------------------- |
| `0`   | Successful completion without recoverable scan errors                                                |
| `1`   | Unexpected execution failure or inaccessible root path                                               |
| `2`   | Invalid CLI arguments, flags, or configuration                                                       |
| `3`   | Completed with recoverable partial failures (e.g., unreadable subdirectories or malformed manifests) |
| `130` | Interrupted gracefully by user (`SIGINT` / `SIGTERM`)                                                |

## JSON Stability

`orbit scan --json`, `orbit stats --json`, and `orbit doctor --json` emit UTF-8 JSON containing `schemaVersion: "1.0.0"` on `stdout` with zero ANSI escape sequences, honoring `NO_COLOR` in human-readable output mode.
