# Orbit Phase 09 — GitHub App Compatibility & Official API Notes

## 1. Library & Protocol Choices

| Area                                  | Choice                                 | Rationale                                                                                                |
| ------------------------------------- | -------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| GitHub App Auth & Installation Tokens | Official `@octokit/app`                | Maintained App JWT signing, installation access token scoping, and token lifecycle without custom crypto |
| REST API Client                       | Official `@octokit/rest`               | Versioned `X-GitHub-Api-Version: 2022-11-28`, typed endpoints, pagination support                        |
| Webhook Verification                  | Official `@octokit/webhooks-methods`   | Standard HMAC-SHA256 `X-Hub-Signature-256` verification over raw request body with constant-time compare |
| Repository Analysis                   | `@orbit/repository-analysis` (pure TS) | Bounded static data-only parsing; zero code execution                                                    |

## 2. Official GitHub App Constraints Honored

1. **Setup URL security**: Never trust `installation_id` query parameters from `/github/setup` redirects as proof of ownership. Always consume a single-use `github_authorization_states` nonce bound to the authenticated Orbit user and independently verify installation access through GitHub before binding.
2. **Webhook deadline**: Validate `X-Hub-Signature-256` over the unmodified raw request body (`request.text()`), persist a minimal verified delivery record + durable `github_sync_jobs` entry, and return `202 Accepted` promptly well inside GitHub's 10-second delivery deadline.
3. **API Versioning & Rate Limits**: Send explicit `X-GitHub-Api-Version` (`2022-11-28` default), respect `x-ratelimit-remaining`, `x-ratelimit-reset`, and `retry-after`, and use conditional requests (`ETag` / `If-None-Match`) when supported.
4. **Least-Privilege Permissions**: Request only `Metadata: read` and `Contents: read`. No repository write, PR, issue, actions, secrets, or admin permissions.
5. **External ID Precision**: Serialize GitHub numeric IDs (account, installation, repository) as base-10 decimal strings in API JSON and store as `bigint` in PostgreSQL to avoid JS precision loss.
6. **Git Tree & Contents Limits**: Handle `truncated: true` Git trees and large files explicitly as `PARTIAL_ANALYSIS` rather than downloading entire private repositories.
7. **GitHub Enterprise Boundary**: Phase 09 targets `https://api.github.com` only. Custom client-supplied API origins are rejected to prevent SSRF.
