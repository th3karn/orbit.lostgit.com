# Orbit Benchmarks

Controlled temporary-fixture benchmark harness in [run.mjs](./run.mjs). Never operates on developer repositories.

## Scenarios

- `pnpm benchmark` — 10 synthetic projects (default quick sanity benchmark)
- `node ./benchmarks/run.mjs --scenario 100` — 100 projects
- `node ./benchmarks/run.mjs --scenario 500` — 500 projects (opt-in larger run)
- `node ./benchmarks/run.mjs --scenario hardlinks` — 20 projects sharing hard-linked blobs
- `node ./benchmarks/run.mjs --scenario workspaces` — 25 nested monorepo workspace packages

All benchmarks report environment metadata, cold and warm execution durations, memory delta, inspected files/directories, and error counts without fabricating savings.
