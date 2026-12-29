# Orbit Backend Services

Reserved for future cloud runtime services introduced in Phases 10–13:

- `workspace-manager`: Lifecycle orchestration for isolated remote development containers.
- `terminal-server`: WebSocket PTY streaming for browser terminals.
- `build-worker`: Remote build and distributed cache execution workers.
- `preview-proxy`: Isolated domain routing for live development preview URLs.

No cloud execution services are active in Phase 1. User repository code must never execute inside `apps/web` request handlers.
