# Dependency Graphs & Semantic Diffing

`@orbit/dependencies/src/graphs/normalize.ts` parses:

- `package-lock.json` / `npm-shrinkwrap.json` (v1/v2/v3 via native `JSON.parse`)
- `pnpm-lock.yaml` (via maintained `yaml` parser — never regex scraping)

Supports cycle-safe DFS cycle counting, direct/transitive/reverse dependency queries, peer-context preservation, and semantic diff categories: `UNCHANGED`, `STRUCTURAL_DIFFERENCE`, `RESOLUTION_CHANGED`, `SOURCE_CHANGED`, `PEER_CONTEXT_CHANGED`, `OPTIONAL_VARIANT_CHANGED`, `MISSING_DEPENDENCY`, `INTEGRITY_CONFLICT`, and `UNSUPPORTED_COMPARISON`.
