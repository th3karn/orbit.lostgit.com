import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  CloudflareR2StorageProvider,
  type ArtifactStorageProvider,
  type StoredObjectManifest,
} from "@orbit/artifact-storage";
import {
  ChunkedSecretRedactor,
  computeBuildCacheKey,
  explainCacheInvalidation,
  isOutputCacheEligible,
  type BuildCacheOutcome,
  type BuildFailureCategory,
  type BuildJobState,
  type BuildSpec,
  type CacheKeyFileInput,
} from "@orbit/build-contracts";

export interface BuildCacheIndexRecord {
  readonly scopedKey: string;
  readonly tenantId: string;
  readonly projectId: string;
  readonly trustClass: string;
  readonly cacheKey: string;
  readonly categoryDigests: Readonly<Record<string, string>>;
  readonly objectId: string;
  readonly producerBuildId: string;
  readonly producerAttemptId: string;
  readonly attemptGeneration: number;
  readonly createdAt: string;
}

export interface BuildExecutionResult {
  readonly buildId: string;
  readonly attemptId: string;
  readonly attemptGeneration: number;
  readonly workerId: string;
  readonly state: BuildJobState;
  readonly cacheKey: string;
  readonly cacheOutcome: BuildCacheOutcome;
  readonly cacheReason: string;
  readonly invalidationCategories: readonly string[];
  readonly compilerInvoked: boolean;
  readonly producerBuildId: string | null;
  readonly artifactId: string | null;
  readonly manifest: StoredObjectManifest | null;
  readonly failureCategory: BuildFailureCategory | null;
  readonly elapsedMs: number;
  readonly redactedLogs: readonly string[];
}

export class SharedBuildCoordinator {
  private readonly cacheIndex = new Map<string, BuildCacheIndexRecord>();
  private readonly latestCategoryByProject = new Map<string, Readonly<Record<string, string>>>();
  private readonly idempotencyMap = new Map<string, { payloadHash: string; buildId: string }>();
  private readonly generationByBuild = new Map<string, number>();
  private readonly cancelledBuilds = new Set<string>();
  private readonly leases = new Map<string, string>();
  readonly storage: ArtifactStorageProvider;

  constructor(storage: ArtifactStorageProvider) {
    this.storage = storage;
  }

  private scopeKey(
    tenantId: string,
    projectId: string,
    trustClass: string,
    cacheKey: string,
  ): string {
    return `${tenantId}:${projectId}:${trustClass}:${cacheKey}`;
  }

  registerSubmission(spec: BuildSpec): {
    readonly buildId: string;
    readonly deduplicated: boolean;
  } {
    const idempKey = `${spec.actorUserId}:${spec.tenantId}:${spec.idempotencyKey}`;
    const payloadHash = crypto.createHash("sha256").update(JSON.stringify(spec)).digest("hex");
    const existing = this.idempotencyMap.get(idempKey);
    if (existing) {
      if (existing.payloadHash !== payloadHash) {
        throw new Error(
          "IDEMPOTENCY_CONFLICT: Same idempotency key reused with a different BuildSpec payload.",
        );
      }
      return { buildId: existing.buildId, deduplicated: true };
    }
    const buildId = `bld_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
    this.idempotencyMap.set(idempKey, { payloadHash, buildId });
    this.generationByBuild.set(buildId, 0);
    return { buildId, deduplicated: false };
  }

  claimNextAttempt(buildId: string): { readonly attemptId: string; readonly generation: number } {
    const nextGen = (this.generationByBuild.get(buildId) ?? 0) + 1;
    this.generationByBuild.set(buildId, nextGen);
    return {
      attemptId: `att_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`,
      generation: nextGen,
    };
  }

  requestCancel(buildId: string): void {
    this.cancelledBuilds.add(buildId);
  }

  isCancelled(buildId: string): boolean {
    return this.cancelledBuilds.has(buildId);
  }

  isCurrentGeneration(buildId: string, generation: number): boolean {
    return (this.generationByBuild.get(buildId) ?? 0) === generation;
  }

  lookupCache(params: {
    readonly tenantId: string;
    readonly projectId: string;
    readonly trustClass: string;
    readonly cacheKey: string;
  }): BuildCacheIndexRecord | null {
    return (
      this.cacheIndex.get(
        this.scopeKey(params.tenantId, params.projectId, params.trustClass, params.cacheKey),
      ) ?? null
    );
  }

  getLatestCategories(tenantId: string, projectId: string, trustClass: string) {
    return this.latestCategoryByProject.get(`${tenantId}:${projectId}:${trustClass}`) ?? null;
  }

  tryAcquireCacheLease(scopedKey: string, attemptId: string): boolean {
    if (this.leases.has(scopedKey)) return false;
    this.leases.set(scopedKey, attemptId);
    return true;
  }

  releaseCacheLease(scopedKey: string, attemptId: string): void {
    if (this.leases.get(scopedKey) === attemptId) {
      this.leases.delete(scopedKey);
    }
  }

  publishCachePointer(record: BuildCacheIndexRecord, buildId: string): boolean {
    // Fence stale workers and cancelled builds from ever publishing cache entries.
    if (
      this.cancelledBuilds.has(buildId) ||
      !this.isCurrentGeneration(buildId, record.attemptGeneration)
    ) {
      return false;
    }
    this.cacheIndex.set(record.scopedKey, record);
    this.latestCategoryByProject.set(
      `${record.tenantId}:${record.projectId}:${record.trustClass}`,
      record.categoryDigests,
    );
    return true;
  }

  getCacheStats(tenantId: string): { readonly entries: number; readonly keys: readonly string[] } {
    const keys: string[] = [];
    for (const [k, v] of this.cacheIndex.entries()) {
      if (v.tenantId === tenantId) keys.push(k);
    }
    return { entries: keys.length, keys };
  }
}

export interface WorkerCompileContext {
  readonly workerId: string;
  readonly workerRoot: string;
  readonly spec: BuildSpec;
  readonly log: (line: string) => void;
}

export interface WorkerBuildParams {
  readonly workerId: string;
  readonly workerRoot: string;
  readonly spec: BuildSpec;
  readonly sourceFiles: readonly {
    readonly path: string;
    readonly content: Buffer;
    readonly executable?: boolean;
  }[];
  readonly configDigest: string;
  readonly upstreamTaskFingerprints?: Readonly<Record<string, string>>;
  readonly compileFn: (
    ctx: WorkerCompileContext,
  ) => Promise<readonly { readonly relativePath: string; readonly content: Buffer }[]>;
  readonly secretValuesForRedaction?: readonly string[];
  readonly overrideBuildId?: string;
}

function sha256Buf(buf: Buffer): string {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

/**
 * Executes a single isolated build attempt in its own workerRoot.
 * Never shares local project directories across workers.
 */
export async function executeWorkerBuild(
  coordinator: SharedBuildCoordinator,
  params: WorkerBuildParams,
): Promise<BuildExecutionResult> {
  const started = Date.now();
  const redactor = new ChunkedSecretRedactor(params.secretValuesForRedaction ?? []);
  const logs: string[] = [];
  const log = (line: string) => {
    const clean = redactor.push(`${line}\n`);
    if (clean) logs.push(clean.trimEnd());
  };

  const buildId = params.overrideBuildId ?? coordinator.registerSubmission(params.spec).buildId;
  const { attemptId, generation } = coordinator.claimNextAttempt(buildId);

  const fileInputs: CacheKeyFileInput[] = params.sourceFiles.map((f) => ({
    path: f.path,
    contentSha256: sha256Buf(f.content),
    executable: Boolean(f.executable),
  }));

  const keyResult = computeBuildCacheKey({
    tenantId: params.spec.tenantId,
    projectId: params.spec.projectId,
    trustClass: params.spec.trustClass,
    taskName: params.spec.target.taskName,
    workspaceRoot: params.spec.target.workspaceMember,
    files: fileInputs,
    lockfileDigest: params.spec.installation.lockfileDigest,
    configDigest: params.configDigest,
    buildArgs: params.spec.installation.installFlags,
    upstreamTaskFingerprints: params.upstreamTaskFingerprints ?? {},
    imageDigest: params.spec.runtime.imageDigest,
    os: params.spec.runtime.os,
    arch: params.spec.runtime.arch,
    nodeVersion: params.spec.runtime.nodeVersion,
    nodeAbi: params.spec.runtime.nodeAbi,
    packageManager: params.spec.runtime.packageManager,
    packageManagerVersion: params.spec.runtime.packageManagerVersion,
    installFlags: params.spec.installation.installFlags,
    patchesDigest: params.spec.installation.patchesDigest,
    publicBuildEnv: params.spec.environment.publicBuildEnv,
    declaredOutputs: params.spec.outputs.declaredPaths,
  });

  const eligibility = isOutputCacheEligible(params.spec);
  let cacheOutcome: BuildCacheOutcome = eligibility.eligible ? "MISS" : "BYPASS";
  let cacheReason = eligibility.reason;
  const prevCats = coordinator.getLatestCategories(
    params.spec.tenantId,
    params.spec.projectId,
    params.spec.trustClass,
  );
  const invalidationCategories = prevCats
    ? explainCacheInvalidation(prevCats, keyResult.categoryDigests)
    : [];

  if (coordinator.isCancelled(buildId)) {
    return {
      buildId,
      attemptId,
      attemptGeneration: generation,
      workerId: params.workerId,
      state: "CANCELLED",
      cacheKey: keyResult.cacheKey,
      cacheOutcome: "BYPASS",
      cacheReason: "Cancelled before execution.",
      invalidationCategories,
      compilerInvoked: false,
      producerBuildId: null,
      artifactId: null,
      manifest: null,
      failureCategory: "USER_CANCELLED",
      elapsedMs: Date.now() - started,
      redactedLogs: logs,
    };
  }

  // Attempt L3 verified output restore when eligible.
  if (eligibility.eligible) {
    const existing = coordinator.lookupCache({
      tenantId: params.spec.tenantId,
      projectId: params.spec.projectId,
      trustClass: params.spec.trustClass,
      cacheKey: keyResult.cacheKey,
    });
    if (existing) {
      try {
        const retrieved = await coordinator.storage.getVerifiedObject({
          objectId: existing.objectId,
          expectedTenantId: params.spec.tenantId,
        });
        if (retrieved) {
          // Restore into worker's private output staging directory.
          for (const f of retrieved.files) {
            const dest = path.join(params.workerRoot, "restored", f.relativePath);
            await fs.mkdir(path.dirname(dest), { recursive: true });
            await fs.writeFile(dest, f.content);
          }
          log(`Cache HIT: restored verified output from producer ${existing.producerBuildId}`);
          const tail = redactor.flush();
          if (tail) logs.push(tail.trimEnd());
          return {
            buildId,
            attemptId,
            attemptGeneration: generation,
            workerId: params.workerId,
            state: "SUCCEEDED",
            cacheKey: keyResult.cacheKey,
            cacheOutcome: "HIT",
            cacheReason: "Verified scoped task output restored; compilation skipped.",
            invalidationCategories: [],
            compilerInvoked: false,
            producerBuildId: existing.producerBuildId,
            artifactId: retrieved.manifest.objectId,
            manifest: retrieved.manifest,
            failureCategory: null,
            elapsedMs: Date.now() - started,
            redactedLogs: logs,
          };
        }
      } catch (err) {
        cacheOutcome = "CORRUPT";
        cacheReason = `Cached object failed verification (${err instanceof Error ? err.message : String(err)}); rebuilding safely.`;
        log(cacheReason);
      }
    } else if (invalidationCategories.length > 0) {
      cacheReason = `Cache MISS due to changed input categories: ${invalidationCategories.join(", ")}`;
    }
  }

  // Write disposable source snapshot into this worker's private root.
  const srcDir = path.join(params.workerRoot, "source");
  await fs.rm(srcDir, { recursive: true, force: true });
  await fs.mkdir(srcDir, { recursive: true });
  for (const f of params.sourceFiles) {
    const dest = path.join(srcDir, f.path);
    await fs.mkdir(path.dirname(dest), { recursive: true });
    await fs.writeFile(dest, f.content);
  }

  // Run compilation callback inside isolated worker root.
  let outputs: readonly { readonly relativePath: string; readonly content: Buffer }[];
  try {
    outputs = await params.compileFn({
      workerId: params.workerId,
      workerRoot: srcDir,
      spec: params.spec,
      log,
    });
  } catch (err) {
    log(`Build failed: ${err instanceof Error ? err.message : String(err)}`);
    const tail = redactor.flush();
    if (tail) logs.push(tail.trimEnd());
    return {
      buildId,
      attemptId,
      attemptGeneration: generation,
      workerId: params.workerId,
      state: coordinator.isCancelled(buildId) ? "CANCELLED" : "FAILED",
      cacheKey: keyResult.cacheKey,
      cacheOutcome,
      cacheReason,
      invalidationCategories,
      compilerInvoked: true,
      producerBuildId: null,
      artifactId: null,
      manifest: null,
      failureCategory: coordinator.isCancelled(buildId) ? "USER_CANCELLED" : "COMPILATION_FAILURE",
      elapsedMs: Date.now() - started,
      redactedLogs: logs,
    };
  }

  if (coordinator.isCancelled(buildId)) {
    log("Build cancelled before publishing cache or artifact.");
    return {
      buildId,
      attemptId,
      attemptGeneration: generation,
      workerId: params.workerId,
      state: "CANCELLED",
      cacheKey: keyResult.cacheKey,
      cacheOutcome,
      cacheReason: "Cancelled before publication.",
      invalidationCategories,
      compilerInvoked: true,
      producerBuildId: null,
      artifactId: null,
      manifest: null,
      failureCategory: "USER_CANCELLED",
      elapsedMs: Date.now() - started,
      redactedLogs: logs,
    };
  }

  // Fence stale attempts before uploading/publishing.
  if (!coordinator.isCurrentGeneration(buildId, generation)) {
    return {
      buildId,
      attemptId,
      attemptGeneration: generation,
      workerId: params.workerId,
      state: "FAILED",
      cacheKey: keyResult.cacheKey,
      cacheOutcome,
      cacheReason: "Stale worker attempt rejected by generation fence.",
      invalidationCategories,
      compilerInvoked: true,
      producerBuildId: null,
      artifactId: null,
      manifest: null,
      failureCategory: "STALE_SOURCE",
      elapsedMs: Date.now() - started,
      redactedLogs: logs,
    };
  }

  const artifactId = `art_${attemptId}`;
  const manifest = await coordinator.storage.putVerifiedObject({
    objectId: artifactId,
    tenantId: params.spec.tenantId,
    projectId: params.spec.projectId,
    trustClass: params.spec.trustClass,
    producerBuildId: buildId,
    producerAttemptId: attemptId,
    cacheKey: keyResult.cacheKey,
    files: outputs,
    retained: true,
  });

  if (eligibility.eligible && params.spec.cache.mode === "read-write") {
    const scopedKey = `${params.spec.tenantId}:${params.spec.projectId}:${params.spec.trustClass}:${keyResult.cacheKey}`;
    if (coordinator.tryAcquireCacheLease(scopedKey, attemptId)) {
      try {
        coordinator.publishCachePointer(
          {
            scopedKey,
            tenantId: params.spec.tenantId,
            projectId: params.spec.projectId,
            trustClass: params.spec.trustClass,
            cacheKey: keyResult.cacheKey,
            categoryDigests: keyResult.categoryDigests,
            objectId: artifactId,
            producerBuildId: buildId,
            producerAttemptId: attemptId,
            attemptGeneration: generation,
            createdAt: new Date().toISOString(),
          },
          buildId,
        );
      } finally {
        coordinator.releaseCacheLease(scopedKey, attemptId);
      }
    }
  }

  const tail = redactor.flush();
  if (tail) logs.push(tail.trimEnd());

  return {
    buildId,
    attemptId,
    attemptGeneration: generation,
    workerId: params.workerId,
    state: "SUCCEEDED",
    cacheKey: keyResult.cacheKey,
    cacheOutcome,
    cacheReason,
    invalidationCategories,
    compilerInvoked: true,
    producerBuildId: buildId,
    artifactId,
    manifest,
    failureCategory: null,
    elapsedMs: Date.now() - started,
    redactedLogs: logs,
  };
}

export function runBuildWorkerPreflight(): void {
  const r2 = new CloudflareR2StorageProvider(process.env);
  process.stdout.write(
    `Orbit Remote Build Worker Preflight\n` +
      `  Cloudflare R2  : ${r2.configured ? "CONFIGURED" : "NOT_CONFIGURED"}\n` +
      `  Public Compute : DISABLED (isolated runtime required for untrusted repos)\n` +
      `  Status         : Local disposable build-cache tests available via pnpm test:builds\n`,
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runBuildWorkerPreflight();
}
