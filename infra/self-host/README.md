# Orbit Self-Host Infrastructure (`infra/self-host`)

Single source of truth for self-hosted Docker Compose definitions, multi-stage Dockerfiles, and Caddy reverse proxy templates.

## Files

| File                                                        | Purpose                                                                                                    |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `docker-compose.yml`                                        | Base Orbit control plane, Studio agent, build worker, Caddy proxy, private network, named volumes          |
| `docker-compose.local.yml`                                  | Windows (Docker Desktop / WSL2) & Linux local dev override (loopback-only `127.0.0.1`)                     |
| `docker-compose.linux.yml`                                  | Linux single-server private deployment override (`public_registration=false`, `untrusted_execution=false`) |
| `docker-compose.supabase.yml`                               | Optional local Supabase stack (`supabase/postgres:15.8.1.060`, `gotrue:v2.170.0`, `postgrest:v12.2.8`)     |
| `docker-compose.external-supabase.yml`                      | Override for external Supabase (skips local containers; zero silent hosted fallback)                       |
| `Caddyfile.local` / `Caddyfile.prod`                        | Reverse proxy configs with WebSocket upgrade, streaming flush, security headers, 256MB artifact limit      |
| `Dockerfile.web` / `Dockerfile.worker` / `Dockerfile.agent` | Non-root multi-stage builds with frozen `pnpm-lock.yaml`                                                   |
| `.env.selfhost.example`                                     | Placeholder-only environment template                                                                      |

## Notes

- **Build-time public config**: `NEXT_PUBLIC_*` variables are compiled into the Next.js bundle in `Dockerfile.web`. Changing `ORBIT_BASE_URL`, `NEXT_PUBLIC_SUPABASE_URL`, or `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` requires rebuilding `orbit-web`.
- **Single-host failure modes**: Losing the single host takes down control plane and workers together; keep encrypted backups and the separate `backup.key` off-host.
- **No Docker socket**: Neither `orbit-web`, `orbit-workspace-agent`, `orbit-proxy`, nor `orbit-build-worker` mounts `/var/run/docker.sock`.
