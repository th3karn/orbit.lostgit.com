# Orbit by LostGit Solutions · Phase 12

## Remote builds, distributed caching and private artifacts

Act as Orbit’s principal web developer and build infrastructure engineer. Apply the judgment of a team with more than 50 years of combined experience in Next.js, TypeScript, PostgreSQL, distributed systems, developer tools and release engineering. You are responsible for implementation, verification and handoff in the existing Orbit monorepo.

**Start with an end-to-end build.** An authorized developer saves a change in Orbit Studio, selects a build target, submits it, closes the browser, returns to the build history, and downloads a verified artifact. A second worker with an empty local cache can reuse the first result for identical eligible inputs. A changed build input forces the appropriate work to run again. A different tenant cannot learn about or restore the first tenant’s result.

Build this workflow first with a disposable, deterministic TypeScript fixture. Then extend it to Next.js, Vite, Express and Turborepo. Implement the code, migrations, interfaces, tests and documentation. Continue beyond the plan.

## 1. Inspect the actual system

1. Read applicable AGENTS.md files, Git status, package scripts, lockfiles, Cargo workspace, existing ADRs, Phase 08–11 notes, Supabase migrations, runtime provider, Studio save protocol, GitHub source adapter and CI.
2. Trace one authenticated operation from browser to database, worker and back. Record where permissions, leases, progress, quotas, secrets and teardown are enforced. A previous phase prompt is a specification, not proof that the code exists.
3. Run the relevant baseline checks. Record the current revision, supported versions, pre-existing failures and missing prerequisites in `docs/phase-12/status.md`. Do not print credentials or modify unrelated work.
4. Reuse the existing job queue, runtime provider, authorization, R2 abstraction, event transport, metering and UI components. Add a package only for an independently testable responsibility. Keep the Next.js application under `apps/web` on `https://orbit.lostgit.com`.
5. If a prerequisite is missing, repair it when feasible. Keep unavailable execution modes disabled. Continue with deterministic provider tests, data models, UI and independent work. Mark simulated, locally integrated and externally verified capabilities separately.

Use a dedicated local database, private temporary object storage, synthetic identities and controlled fixture repositories. Do not modify real GitHub repositories, personal project directories, existing global package stores, production infrastructure or DNS. Do not spend money, publish, deploy or push. Do not run untrusted repository code on the host. Do not enable public compute.

## 2. Define the build contract before building the UI

Implement a versioned BuildSpec. Validate it at the server and worker boundaries. Prefer the repository’s existing types and validators.

| Field        | Required behavior                                                                                                                       |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| Identity     | Resolve actor, tenant, workspace and project from trusted records. Use a per-request idempotency key.                                   |
| Source       | Discriminated union of an authorized immutable GitHub commit or a private immutable Studio snapshot with a revision manifest.           |
| Target       | Approved project root, workspace member and declared script or reviewed task graph.                                                     |
| Runtime      | Immutable runtime image digest, OS, architecture, toolchain, Node.js and package manager versions.                                      |
| Installation | Lockfile digest, install policy, patches, workspace graph, registry trust scope and script policy.                                      |
| Environment  | Allowlisted build inputs, non-sensitive values and authorized secret references. Never include raw secrets in persisted specifications. |
| Execution    | Resource profile, timeout, output limits, network policy and trust class.                                                               |
| Outputs      | Declared relative output paths, artifact kind, packaging policy, sensitivity and retention.                                             |
| Cache        | Policy version, permitted read/write scope, cache mode, deterministic eligibility and reason codes.                                     |

A build ID identifies a logical request. An attempt ID identifies a worker execution. A cache key identifies reusable inputs. An artifact ID identifies an immutable output. Keep all four separate.

### Source semantics

- GitHub builds use the exact reviewed commit. Resolve mutable refs once. Revalidate access at admission, retrieval and private result delivery. Never silently switch to the latest branch tip.
- Studio builds include authorized saved edits, additions, deletions and renames. Offer **Save all and build**, **Build last saved revision** and **Cancel** when dirty buffers exist. If a save conflicts, stop and offer the Phase 11 conflict UI.
- Capture one consistent revision. Use the existing snapshot provider or a bounded copy with pre/post revision checks. If a consistent snapshot cannot be acquired, return SOURCE_CHANGED. Never mix files from different revisions.
- A build runs in a disposable copy. Do not change the running development workspace, its dependencies, Git index or live development server. Do not include trash, recovery data, personal credentials, runtime control files or undeclared secrets in the source bundle.
- A retry of the same build uses its original snapshot. “Build latest” creates a new request. Expired or revoked sources must produce actionable errors.

## 3. Make execution reliable under failure

Reuse Phase 10’s scheduler and Phase 09’s durable queue. The Next.js API authenticates and authorizes, validates the spec, creates the request and outbox entry atomically and returns HTTP 202 with a status URL. A trusted worker claims the job. Only the approved isolated runtime runs user scripts.

Use a documented transition table. Suggested job states are QUEUED, PREPARING, RUNNING, FINALIZING, SUCCEEDED, FAILED, CANCEL_REQUESTED, CANCELLED and TIMED_OUT. Store task states and cache outcomes separately. A successful cache restore counts as a successful result with provenance.

- Enforce uniqueness on actor, tenant and idempotency key. The same request returns the same build ID. Reusing the key with a different payload returns a conflict.
- Claim atomically with a lease, heartbeat and monotonically increasing attempt generation. Compare the generation in all final writes. A stale worker must be unable to publish a cache index, change final status, release another attempt’s resources or charge usage.
- Bound tenant concurrency, node capacity, CPU, RAM, process count, storage, execution time, queue wait, log volume and artifact size. Apply fair scheduling. Reserve compute only when needed. Account for extraction and upload costs.
- Cancel queued jobs immediately. For running work, signal the owned sandbox, allow a bounded grace period, stop remaining owned processes, verify termination and reconcile reservations. A browser disconnect must not cancel a build. Define a single transactional winner for cancellation versus successful completion.
- Retry transient infrastructure failures with bounded jitter. Do not retry syntax errors, missing lockfiles, authorization failures or user cancellation automatically. Separate upload retries from build retries. Preserve the original source and configuration.
- Treat queue delivery as repeatable. Implement idempotent effects, durable checkpoints, orphan reconciliation and dead-letter visibility. Never promise exactly-once process execution.
- Preserve useful failure evidence. Report stage, exit status, diagnostic category and suggested action. Distinguish compilation failure, type error, dependency failure, stale source, timeout, memory limit, quota exhaustion, unavailable runtime and artifact failure.

## 4. Keep builds isolated

Use Phase 10 admission checks. Do not add a generic HTTP command executor. Treat every project script, dependency, configuration file, plugin and generated archive as untrusted.

- Run non-root with private scratch storage, enforced resource limits and restricted networking. No host namespaces, host management sockets, administrative mounts, shared writable package stores or platform credentials.
- Fetch source and private packages through approved trusted components. Use short-lived, narrowly scoped access. Never mount a GitHub App key, R2 administrator key, Supabase secret key or remote-cache signing secret inside a build.
- Do not pass secrets to pull requests or unreviewed source. Explicitly approved secret-bearing builds default to no reusable task outputs or shared compiler caches. Never place secret values, secret-derived digests or credential-bearing URLs in cache metadata.
- For eligible secret-free builds, use only declared environment inputs. Deny undeclared runtime inputs where achievable. If the build depends on uncontrolled external data, mutable network resources, time or untracked files, disable final-result reuse until those inputs are captured reliably.
- Recheck permissions before publishing or delivering results. Stop unauthorized streams after revocation. Separate fork contributions, trusted branches and unrelated projects even within the same tenant.

## 5. Implement three independent cache layers

| Layer             | What it may reuse                                                                    | What a hit means                                    |
| ----------------- | ------------------------------------------------------------------------------------ | --------------------------------------------------- |
| Dependency cache  | Phase 04/10 verified package content, scoped by registry and compatibility           | Some downloads or preparation work were avoided.    |
| Framework cache   | Compatible intermediate compiler state such as scoped Next.js cache files            | The framework still executes the build.             |
| Task output cache | Complete declared outputs and manifest for an eligible successful deterministic task | The task may be skipped after verified restoration. |

A downloadable build artifact has its own permissions, lineage and retention. A cache eviction must not delete an artifact that is still retained. Never count a dependency hit as a skipped compilation.

### Cache key correctness

Use the project’s maintained standard digest implementation over a versioned canonical encoding. Define field ordering, missing versus empty values, file ordering, path semantics and schema upgrades. Do not use timestamps, branch names or commit IDs alone.

Include tenant, project, trust class, task, relevant workspace root, source input digest, relative paths, file content, executable mode where meaningful, deletions, manifests, lockfiles, relevant config, build arguments, upstream task fingerprints, template digest, OS, architecture, Node ABI, package manager version, install flags, patches and allowed public build environment. Include NEXT_PUBLIC_* and Vite public inputs that affect output. Keep sensitive values out of reports.

Start with conservative full scoped input hashing. Narrow task inputs only when tests prove unaffected tasks are reusable. Use explicit HIT, MISS, BYPASS, CORRUPT and UNAVAILABLE results. Explain the changed input category without revealing sensitive values. Support normal, read-only and fully disabled cache modes. A clean verification run must bypass all configured layers, including nested task runners, or disclose exactly which layers remained active.

### Publication and restoration

1. Authorize the namespace on the server. Keep cache objects private. Default scope is tenant + project + trust class. Never reveal another tenant’s key existence or timing diagnostics.
2. Permit only successful eligible attempts to publish. Use a per-key lease or equivalent single-writer policy. Waiting workers must be cancellable and have bounded wait times.
3. Collect declared outputs into a bounded staging area. Reject absolute paths, traversal, device files, duplicate destinations, unsafe links and files outside approved roots. Enforce file count, expanded byte and compression limits.
4. Publish to an immutable attempt-specific object. Verify size and digest. Commit a trusted manifest pointer only after verification and a current lease check. A failed upload leaves no readable cache index.
5. Verify the trusted manifest, scope, integrity and compatibility before restore. Extract into private empty staging, validate expected outputs, then promote only inside the disposable build environment. Do not overwrite source files.
6. A missing or corrupt optional cache becomes a visible miss and a safe rebuild when permitted. Never skip required checks. Treat a failed required artifact upload as a build delivery failure. Do not describe an unavailable artifact as downloadable.
7. Reconcile abandoned uploads and stale indexes. Use retention policies, reference checks, quotas and dry-run garbage collection. Preserve actively read, pinned or independently retained objects. Never delete an entire user bucket or developer cache.

## 6. Implement framework-specific build adapters

Follow project declarations and installed versions. Verify command syntax against official documentation. Preserve npm, pnpm, Yarn and Bun behavior where supported. Use the appropriate frozen install and never silently migrate the project or update a lockfile.

| Target             | Required behavior                                                                                                                                                                                                                                                                           |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TypeScript library | Compile a controlled fixture, collect declared JS and types, verify an independent consumer can use them.                                                                                                                                                                                   |
| React and Vite     | Respect configured root, mode, base and output directory. Test generated asset references in an isolated fixture.                                                                                                                                                                           |
| Next.js            | Run the real production build. Keep intermediate cache separate from release assets. Distinguish static export, standalone output and ordinary server builds. Account for runtime files, public assets and static assets per mode. Never present every .next directory as a static website. |
| Express and MERN   | Treat server and client as separate targets. Support declared compilation or explicit packaging. A plain JS server with no build script should explain its eligibility. Do not start production databases or invent a compile step.                                                         |
| Turborepo          | Use the pinned tool’s task planning facilities. Account for workspace dependencies, inputs, outputs and environment. Demonstrate that a shared library edit rebuilds its consumers and leaves an unrelated package eligible for reuse.                                                      |

For monorepos, validate the task graph, reject cycles and missing dependencies, schedule ready tasks with bounded concurrency, preserve per-task status and skip blocked descendants. Avoid parallel tasks writing overlapping output paths. Let one scheduler own a given task graph. Do not execute each task twice by nesting independent orchestration around Turbo.

Implement a real Turborepo integration with observable task outcomes. If exposing a Turbo-compatible remote cache, follow the current official OpenAPI contract for the pinned client, including authentication, scope validation, supported operations and headers. Treat captured task logs as sensitive. Never forward infrastructure signing keys into untrusted tasks. If safe protocol support is incomplete, use Orbit-managed artifact reuse around eligible Turbo builds, label the integration accurately and document the missing compatibility tests.

## 7. Store private artifacts and build evidence

Extend Phase 10 storage with a local private provider and a Cloudflare R2 adapter using the documented supported S3 operations. Test providers through one contract suite. Do not create a live bucket or run billable operations. When R2 credentials are unavailable, run isolated contract tests and mark live verification pending.

- Record immutable artifact ID, producer build and attempt, tenant, source revision, target, declared output paths, manifest digest, content digest, bytes, creation time, retention and availability.
- Validate required artifacts against a target-specific manifest. Exclude caches, undeclared source, credentials, internal logs and development dumps. Restrict source maps by explicit policy.
- Authorize every listing and download. Use a controlled download or short-lived scoped link. Do not serve untrusted HTML or JS inline from the Orbit origin. Do not expose raw object paths or arbitrary upload URLs.
- Show the original producer when a later build reuses the output. Protect retained artifacts from deletion when a cache entry expires. Record missing, expired, revoked and failed states accurately.
- Keep artifacts distinct from deployment. Phase 12 produces and verifies outputs. It does not ship them to production.

## 8. Integrate Supabase, APIs, Studio, CLI and Desktop

Extend existing tables and services before adding new ones. Use versioned migrations for build requests, attempts, tasks, ordered events, private log references, artifacts, cache manifests, leases and usage intervals as needed. Include indexes for scoped history, active attempts, event replay and retention. Protect tenant-facing rows with explicit grants and RLS. Keep worker state and sensitive storage references private. Use typed database bindings and fixtures with two unrelated tenants.

Under `/api/v1/workspaces/[id]/builds`, support authorized plan, submit, list, detail, event replay, cancel, retry and artifact access. Use existing application conventions. Separate build.read, build.run, build.cancel, artifact.download and cache.manage capabilities. No browser-supplied host paths, commands, object keys or credentials. Rate-limit submissions and bound history pagination.

Stream sanitized logs using Phase 11’s transport or authenticated SSE when supported. Sequence events per attempt. On reconnect, replay from the last acknowledged position and remove duplicates. Bound buffers, redact known secrets across chunk boundaries, sanitize terminal control characters, enforce retention and make truncation visible. Do not send raw logs to analytics. Never present cached logs as a fresh execution.

Implement these surfaces using Orbit's existing dark/light design and components.

- **Studio** — Build action, target picker, saved revision, pending edits, live task status, cancel, retry, Problems links and output panel. Preserve editor state throughout. Link a diagnostic to an authorized in-root file only. Warn if its current revision differs.
- **Build history** — `/app/workspaces/[workspaceId]/builds` and `/app/workspaces/[workspaceId]/builds/[buildId]`. Include source SHA or snapshot, initiator, elapsed vs queue time, task timeline, cache explanations, exit category, artifacts and resource usage. Use the actual route parameter convention already present.
- **Cache management** — Show layer-specific hits, misses, logical bytes, stored bytes, expiry and permissions. Include a scoped invalidation preview and explicit approval. Do not purge unrelated caches.
- **CLI** — Implement equivalents of `orbit build plan`, `orbit build run`, `orbit build list`, `orbit build show`, `orbit build logs --follow`, `orbit build cancel`, `orbit build retry`, `orbit build artifacts` and `orbit cache stats`. Resolve the workspace explicitly. Support machine-readable output, documented exit codes and a true dry run. Disconnecting a log stream must not cancel execution.
- **Desktop** — Expose active build status, history and authorized navigation through the existing client. Local scan and cleanup remain available without cloud configuration.

Keep all private data out of shared HTTP caches. Use accessible keyboard navigation, real empty and error states, responsive tables and bounded live updates. Never create a simulated successful production dashboard.

## 9. Prove the implementation

Write the following tests against local disposable fixtures. For cache verification, use separate worker roots with no shared checkout or local task cache. They may share only the intended backend services. A test double proves a contract, not a functioning runtime.

| Test                  | Required evidence                                                                                                                                                                                              |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A. Cold build         | Worker A executes the deterministic fixture, verifies expected output, records an artifact and publishes a scoped cache entry.                                                                                 |
| B. Distributed reuse  | Clean worker B restores A’s result. A trusted invocation counter proves the compiler was skipped. The restored output matches A’s manifest and passes an independent consumer smoke test.                      |
| C. Clean comparison   | Force a cache-disabled build in a fresh root. Compare deterministic output contents. Explain framework-generated variation explicitly. Disable unsupported final reuse when correctness is uncertain.          |
| D. Invalidation       | Change source, delete a file, change lockfile, public environment, compiler config, patch, upstream task, image or architecture independently. Each relevant change misses. A cosmetic UI preference does not. |
| E. Studio changes     | Save an uncommitted edit, create a file and remove another. Verify the build uses that snapshot, preserves the live workspace and ignores later edits. Exercise a conflicting save.                            |
| F. Permissions        | A different tenant, revoked user, fork or unrelated project cannot list, stream, restore, publish or download outside its scope. Repository access loss interrupts further protected access.                   |
| G. Corruption         | A partial upload, invalid manifest, missing object or mismatched digest yields no false hit and no restored unverified files.                                                                                  |
| H. Concurrency        | Simultaneous identical requests, a vanished worker, expired lease and delayed completion cannot duplicate finalization, usage records or active resource cleanup.                                              |
| I. Cancellation       | Cancel queued, running and uploading attempts. Confirm actual runtime termination, reservation reconciliation and absence of cancelled cache publication.                                                      |
| J. Service failures   | Test cache unavailable, required artifact storage unavailable, quota exceeded, worker restart, log truncation and reconnect. Show correct user-facing status.                                                  |
| K. Framework behavior | Build controlled Next.js, Vite, TypeScript/Express and Turbo fixtures. Verify declared outputs and smoke-test artifacts in disposable runtimes without access to the original checkout.                        |
| L. Regression         | Verify local CLI and Desktop, website, Studio editing, GitHub read-only permissions, workspace persistence and recovery still work.                                                                            |

Benchmark cold, warm dependency, warm compiler, exact task restore, changed leaf and changed shared package separately. Record actual repetitions, machine and runtime profile, queue time, install, execution, verification, transfer, total elapsed time, bytes transferred, cache outcomes and measured resource use. Include medians where meaningful. Calculate a time difference only from comparable runs. Report slower cache restores honestly. Never convert estimates into monetary savings or claim universal speedups.

## 10. Execution order and handoff

1. Audit and record evidence. Add the failing two-worker acceptance test first.
2. Deliver the working local vertical slice with durable jobs, isolated fixture execution, private artifact storage and a clean-worker cache hit.
3. Add failure recovery, authorization tests, cache invalidation, quota enforcement and retention.
4. Complete framework adapters, Studio snapshot builds, logs, history, CLI, Desktop and R2 integration.
5. Execute the test matrix, compare clean and warm builds, review regressions, fix defects and rerun affected checks.

Use actual repository scripts. Add documented root equivalents for `pnpm dev:build-worker`, `pnpm builds:doctor`, `pnpm test:builds`, `pnpm test:build-cache`, `pnpm test:builds:e2e`, `pnpm benchmark:builds` and `pnpm check:builds` where needed. Verify formatting, lint, type checks, relevant database and RLS tests, affected package builds, browser tests, native checks where changed and prior regression suites. No placeholder success scripts.

Maintain `docs/phase-12/status.md` with the first failing case, architecture decisions, commands, results, remaining blockers and next task. Document local setup, cache-key schema, compatibility, recovery, retention, security and the real benchmark results. Add user guides under `/doc/cloud/builds`, `/doc/cloud/caching` and `/doc/cli/build` following existing routing. Do not publish unverified features.

At completion show the build IDs and source revisions for A, B and D, worker identities, task invocation counts, producer lineage, cache reasons, digest comparison, elapsed times and cleanup results. Redact private data. Report PASS, FAIL, PARTIAL, BLOCKED or NOT RUN for every gate. Distinguish local integration, mocked provider and live integration. A passing frontend build alone is insufficient.

If a genuine runtime or external credential is missing, do not bypass isolation. Finish independent tests and work. State the exact missing requirement and the next verification command. Document the interfaces Phase 13 needs for self-hosting, including worker startup, private storage, migrations, health checks and graceful shutdown.

## Official references to check against the installed versions

- [Next.js CI build caching](https://nextjs.org/docs/app/guides/ci-build-caching)
- [Next.js environment variables](https://nextjs.org/docs/app/guides/environment-variables)
- [Turborepo caching](https://turborepo.dev/docs/crafting-your-repository/caching)
- [Turborepo remote cache and OpenAPI specification](https://turborepo.dev/docs/core-concepts/remote-caching)
- [Cloudflare R2 S3 API compatibility](https://developers.cloudflare.com/r2/api/s3/api/)

Begin now. Inspect the existing monorepo, write the first acceptance test and implement the smallest complete build path. Continue through the remaining milestones without waiting for routine approval.
