import crypto from "node:crypto";
import { z } from "zod";

export const BUILD_SPEC_VERSION = "1.0.0" as const;
export const CACHE_KEY_SCHEMA_VERSION = "1.0.0" as const;

export const BUILD_JOB_STATES = [
  "QUEUED",
  "PREPARING",
  "RUNNING",
  "FINALIZING",
  "SUCCEEDED",
  "FAILED",
  "CANCEL_REQUESTED",
  "CANCELLED",
  "TIMED_OUT",
] as const;
export type BuildJobState = (typeof BUILD_JOB_STATES)[number];

export const BUILD_TRANSITIONS: Readonly<Record<BuildJobState, readonly BuildJobState[]>> = {
  QUEUED: ["PREPARING", "CANCELLED", "FAILED"],
  PREPARING: ["RUNNING", "CANCEL_REQUESTED", "FAILED", "TIMED_OUT"],
  RUNNING: ["FINALIZING", "CANCEL_REQUESTED", "FAILED", "TIMED_OUT"],
  FINALIZING: ["SUCCEEDED", "CANCEL_REQUESTED", "FAILED", "TIMED_OUT"],
  CANCEL_REQUESTED: ["CANCELLED", "SUCCEEDED", "FAILED"],
  SUCCEEDED: [],
  FAILED: [],
  CANCELLED: [],
  TIMED_OUT: [],
};

export function canTransitionBuildState(from: BuildJobState, to: BuildJobState): boolean {
  return BUILD_TRANSITIONS[from].includes(to);
}

export const BUILD_CACHE_OUTCOMES = ["HIT", "MISS", "BYPASS", "CORRUPT", "UNAVAILABLE"] as const;
export type BuildCacheOutcome = (typeof BUILD_CACHE_OUTCOMES)[number];

export const BUILD_CACHE_MODES = ["read-write", "read-only", "disabled"] as const;
export type BuildCacheMode = (typeof BUILD_CACHE_MODES)[number];

export const BUILD_TRUST_CLASSES = ["trusted-branch", "studio-saved", "fork-untrusted"] as const;
export type BuildTrustClass = (typeof BUILD_TRUST_CLASSES)[number];

export const BUILD_FRAMEWORKS = [
  "typescript",
  "vite",
  "nextjs",
  "express",
  "mern",
  "turborepo",
] as const;
export type BuildFramework = (typeof BUILD_FRAMEWORKS)[number];

export const BUILD_FAILURE_CATEGORIES = [
  "COMPILATION_FAILURE",
  "TYPE_ERROR",
  "DEPENDENCY_FAILURE",
  "STALE_SOURCE",
  "TIMEOUT",
  "MEMORY_LIMIT",
  "QUOTA_EXHAUSTION",
  "UNAVAILABLE_RUNTIME",
  "ARTIFACT_FAILURE",
  "AUTHORIZATION_FAILURE",
  "USER_CANCELLED",
  "INVALID_CONFIGURATION",
] as const;
export type BuildFailureCategory = (typeof BUILD_FAILURE_CATEGORIES)[number];

export const BuildSourceSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("github-commit"),
    githubRepositoryId: z.string().regex(/^\d{1,20}$/),
    commitSha: z.string().regex(/^[0-9a-f]{40}$/i),
    projectRoot: z.string().min(1).max(300).default("."),
  }),
  z.object({
    kind: z.literal("studio-snapshot"),
    snapshotId: z.string().min(1).max(128),
    revisionDigest: z.string().regex(/^[0-9a-f]{64}$/i),
    projectRoot: z.string().min(1).max(300).default("."),
  }),
]);

export const BuildSpecSchema = z
  .object({
    specVersion: z.literal(BUILD_SPEC_VERSION).default(BUILD_SPEC_VERSION),
    idempotencyKey: z.string().min(8).max(128),
    tenantId: z.string().min(1).max(128),
    workspaceId: z.string().min(1).max(128),
    projectId: z.string().min(1).max(128),
    actorUserId: z.string().min(1).max(128),
    trustClass: z.enum(BUILD_TRUST_CLASSES).default("studio-saved"),
    source: BuildSourceSchema,
    target: z.object({
      framework: z.enum(BUILD_FRAMEWORKS),
      workspaceMember: z.string().min(1).max(120).default("."),
      taskName: z.string().min(1).max(80).default("build"),
      declaredScript: z.string().min(1).max(80).default("build"),
    }),
    runtime: z.object({
      imageDigest: z.string().min(1).max(200),
      os: z.string().min(1).max(32),
      arch: z.string().min(1).max(32),
      nodeVersion: z.string().min(1).max(32),
      nodeAbi: z.string().min(1).max(32),
      packageManager: z.enum(["npm", "pnpm", "yarn", "bun"]),
      packageManagerVersion: z.string().min(1).max(32),
    }),
    installation: z.object({
      lockfileDigest: z.string().min(1).max(128),
      installFlags: z.array(z.string().max(64)).max(20).default(["--frozen-lockfile"]),
      patchesDigest: z.string().max(128).default("none"),
      ignoreScripts: z.boolean().default(true),
    }),
    environment: z.object({
      publicBuildEnv: z.record(z.string(), z.string()).default({}),
      secretReferenceNames: z.array(z.string().regex(/^[A-Z][A-Z0-9_]{1,63}$/)).default([]),
    }),
    execution: z.object({
      profileId: z.enum(["STARTER", "STANDARD", "PERFORMANCE", "PROFESSIONAL"]).default("STANDARD"),
      timeoutSeconds: z.number().int().min(10).max(3600).default(600),
      maxLogBytes: z
        .number()
        .int()
        .min(1024)
        .max(50 * 1024 * 1024)
        .default(5 * 1024 * 1024),
      maxArtifactBytes: z
        .number()
        .int()
        .min(1024)
        .max(2 * 1024 * 1024 * 1024)
        .default(256 * 1024 * 1024),
      networkPolicy: z.enum(["none", "registry-only"]).default("none"),
    }),
    outputs: z.object({
      declaredPaths: z.array(z.string().min(1).max(200)).min(1).max(50),
      artifactKind: z.enum([
        "library-dist",
        "static-site",
        "nextjs-server",
        "nextjs-standalone",
        "nextjs-export",
        "service-bundle",
      ]),
      includeSourceMaps: z.boolean().default(false),
      retentionDays: z.number().int().min(1).max(365).default(30),
    }),
    cache: z.object({
      mode: z.enum(BUILD_CACHE_MODES).default("read-write"),
      deterministicEligible: z.boolean().default(true),
      dependencyCacheEnabled: z.boolean().default(true),
      frameworkCacheEnabled: z.boolean().default(true),
      outputCacheEnabled: z.boolean().default(true),
    }),
  })
  .strict();

export type BuildSpec = z.infer<typeof BuildSpecSchema>;

export function isOutputCacheEligible(spec: BuildSpec): {
  readonly eligible: boolean;
  readonly reason: string;
} {
  if (spec.cache.mode === "disabled" || !spec.cache.outputCacheEnabled) {
    return { eligible: false, reason: "Output cache disabled by build specification." };
  }
  if (!spec.cache.deterministicEligible) {
    return { eligible: false, reason: "Task marked non-deterministic by build specification." };
  }
  if (spec.trustClass === "fork-untrusted") {
    return {
      eligible: false,
      reason: "Untrusted fork builds cannot publish or reuse shared outputs.",
    };
  }
  if (spec.environment.secretReferenceNames.length > 0) {
    return {
      eligible: false,
      reason: "Secret-bearing builds default to no reusable task outputs.",
    };
  }
  return { eligible: true, reason: "Eligible for scoped task output cache." };
}

export interface CacheKeyFileInput {
  readonly path: string;
  readonly contentSha256: string;
  readonly executable?: boolean;
  readonly deleted?: boolean;
}

export interface BuildCacheKeyInputs {
  readonly tenantId: string;
  readonly projectId: string;
  readonly trustClass: BuildTrustClass;
  readonly taskName: string;
  readonly workspaceRoot: string;
  readonly files: readonly CacheKeyFileInput[];
  readonly lockfileDigest: string;
  readonly configDigest: string;
  readonly buildArgs: readonly string[];
  readonly upstreamTaskFingerprints: Readonly<Record<string, string>>;
  readonly imageDigest: string;
  readonly os: string;
  readonly arch: string;
  readonly nodeVersion: string;
  readonly nodeAbi: string;
  readonly packageManager: string;
  readonly packageManagerVersion: string;
  readonly installFlags: readonly string[];
  readonly patchesDigest: string;
  readonly publicBuildEnv: Readonly<Record<string, string>>;
  readonly declaredOutputs: readonly string[];
}

export interface BuildCacheKeyResult {
  readonly schemaVersion: typeof CACHE_KEY_SCHEMA_VERSION;
  readonly cacheKey: string;
  readonly categoryDigests: Readonly<Record<string, string>>;
}

function sha256(value: string): string {
  return crypto.createHash("sha256").update(value, "utf8").digest("hex");
}

function canonicalRecord(rec: Readonly<Record<string, string>>): string {
  const keys = Object.keys(rec).sort();
  return JSON.stringify(keys.map((k) => [k, rec[k] ?? ""]));
}

/**
 * Computes a deterministic, versioned canonical SHA-256 build cache key.
 * NEVER uses commit IDs, branch names, or timestamps alone.
 * Records per-category digests so invalidation can explain WHAT changed without leaking secrets.
 */
export function computeBuildCacheKey(inputs: BuildCacheKeyInputs): BuildCacheKeyResult {
  const sortedFiles = [...inputs.files]
    .map((f) => ({
      path: f.path.replace(/\\/g, "/"),
      contentSha256: f.contentSha256,
      executable: Boolean(f.executable),
      deleted: Boolean(f.deleted),
    }))
    .sort((a, b) => a.path.localeCompare(b.path));

  // Include only allowlisted public build env (NEXT_PUBLIC_*, VITE_*, NODE_ENV).
  const allowedEnv: Record<string, string> = {};
  for (const [k, v] of Object.entries(inputs.publicBuildEnv)) {
    if (k.startsWith("NEXT_PUBLIC_") || k.startsWith("VITE_") || k === "NODE_ENV") {
      allowedEnv[k] = v;
    }
  }

  const categoryDigests: Record<string, string> = {
    scope: sha256(
      JSON.stringify([
        inputs.tenantId,
        inputs.projectId,
        inputs.trustClass,
        inputs.taskName,
        inputs.workspaceRoot,
      ]),
    ),
    source: sha256(JSON.stringify(sortedFiles)),
    lockfile: sha256(inputs.lockfileDigest),
    config: sha256(
      JSON.stringify([inputs.configDigest, inputs.buildArgs, [...inputs.declaredOutputs].sort()]),
    ),
    upstream: sha256(canonicalRecord(inputs.upstreamTaskFingerprints)),
    runtime: sha256(
      JSON.stringify([
        inputs.imageDigest,
        inputs.os,
        inputs.arch,
        inputs.nodeVersion,
        inputs.nodeAbi,
        inputs.packageManager,
        inputs.packageManagerVersion,
        inputs.installFlags,
      ]),
    ),
    patches: sha256(inputs.patchesDigest),
    publicEnv: sha256(canonicalRecord(allowedEnv)),
  };

  const cacheKey = sha256(
    JSON.stringify([CACHE_KEY_SCHEMA_VERSION, canonicalRecord(categoryDigests)]),
  );

  return {
    schemaVersion: CACHE_KEY_SCHEMA_VERSION,
    cacheKey,
    categoryDigests,
  };
}

export function explainCacheInvalidation(
  previous: Readonly<Record<string, string>>,
  current: Readonly<Record<string, string>>,
): string[] {
  const changed: string[] = [];
  const allKeys = new Set([...Object.keys(previous), ...Object.keys(current)]);
  for (const k of [...allKeys].sort()) {
    if (previous[k] !== current[k]) {
      changed.push(k);
    }
  }
  return changed;
}

export interface MonorepoTaskNode {
  readonly id: string;
  readonly packageName: string;
  readonly dependsOn: readonly string[];
  readonly outputs: readonly string[];
}

/**
 * Validates a monorepo task graph (rejects cycles, missing dependencies, and overlapping outputs).
 * Returns topological execution order and computes transitive rebuild set for changed packages.
 */
export function planMonorepoTaskGraph(
  tasks: readonly MonorepoTaskNode[],
  changedPackages: readonly string[] = [],
): {
  readonly valid: boolean;
  readonly error: string | null;
  readonly order: readonly string[];
  readonly affectedTasks: readonly string[];
  readonly reusableTasks: readonly string[];
} {
  const byId = new Map<string, MonorepoTaskNode>();
  const outputOwners = new Map<string, string>();

  for (const t of tasks) {
    if (byId.has(t.id)) {
      return {
        valid: false,
        error: `Duplicate task id: ${t.id}`,
        order: [],
        affectedTasks: [],
        reusableTasks: [],
      };
    }
    byId.set(t.id, t);
    for (const out of t.outputs) {
      const normalized = out.replace(/\\/g, "/");
      const owner = outputOwners.get(normalized);
      if (owner) {
        return {
          valid: false,
          error: `Overlapping output path "${normalized}" between "${owner}" and "${t.id}".`,
          order: [],
          affectedTasks: [],
          reusableTasks: [],
        };
      }
      outputOwners.set(normalized, t.id);
    }
  }

  for (const t of tasks) {
    for (const dep of t.dependsOn) {
      if (!byId.has(dep)) {
        return {
          valid: false,
          error: `Task "${t.id}" depends on missing task "${dep}".`,
          order: [],
          affectedTasks: [],
          reusableTasks: [],
        };
      }
    }
  }

  const visited = new Set<string>();
  const visiting = new Set<string>();
  const order: string[] = [];

  const dfs = (id: string): boolean => {
    if (visited.has(id)) return true;
    if (visiting.has(id)) return false;
    visiting.add(id);
    const node = byId.get(id);
    if (node) {
      for (const dep of node.dependsOn) {
        if (!dfs(dep)) return false;
      }
    }
    visiting.delete(id);
    visited.add(id);
    order.push(id);
    return true;
  };

  for (const t of tasks) {
    if (!dfs(t.id)) {
      return {
        valid: false,
        error: `Cycle detected involving task "${t.id}".`,
        order: [],
        affectedTasks: [],
        reusableTasks: [],
      };
    }
  }

  const changedSet = new Set(changedPackages);
  const affected = new Set<string>();
  for (const id of order) {
    const node = byId.get(id);
    if (!node) continue;
    if (changedSet.has(node.packageName) || node.dependsOn.some((d) => affected.has(d))) {
      affected.add(id);
    }
  }

  return {
    valid: true,
    error: null,
    order,
    affectedTasks: order.filter((id) => affected.has(id)),
    reusableTasks: order.filter((id) => !affected.has(id)),
  };
}

export interface BuildFrameworkAdapterSpec {
  readonly framework: BuildFramework;
  readonly defaultOutputPaths: readonly string[];
  readonly frameworkCachePaths: readonly string[];
  readonly supportsStaticExport: boolean;
  readonly notes: string;
}

export const BUILD_FRAMEWORK_ADAPTERS: Readonly<Record<BuildFramework, BuildFrameworkAdapterSpec>> =
  {
    typescript: {
      framework: "typescript",
      defaultOutputPaths: ["dist"],
      frameworkCachePaths: [],
      supportsStaticExport: false,
      notes: "Compiles declared JS and .d.ts outputs for library consumers.",
    },
    vite: {
      framework: "vite",
      defaultOutputPaths: ["dist"],
      frameworkCachePaths: ["node_modules/.vite"],
      supportsStaticExport: true,
      notes: "Respects Vite root, mode, base, and public VITE_* variables.",
    },
    nextjs: {
      framework: "nextjs",
      defaultOutputPaths: [".next"],
      frameworkCachePaths: [".next/cache"],
      supportsStaticExport: false,
      notes:
        "Keeps .next/cache separate from release outputs; distinguishes server, standalone, and export modes.",
    },
    express: {
      framework: "express",
      defaultOutputPaths: ["dist"],
      frameworkCachePaths: [],
      supportsStaticExport: false,
      notes:
        "Plain JS Express servers without a build script require explicit packaging rather than fake compilation.",
    },
    mern: {
      framework: "mern",
      defaultOutputPaths: ["client/dist", "server/dist"],
      frameworkCachePaths: [],
      supportsStaticExport: false,
      notes: "Client and server targets build separately; never provisions production databases.",
    },
    turborepo: {
      framework: "turborepo",
      defaultOutputPaths: ["dist", ".next"],
      frameworkCachePaths: [".turbo"],
      supportsStaticExport: false,
      notes:
        "Orbit-managed artifact reuse around eligible Turbo tasks; single scheduler owns each graph.",
    },
  };

/**
 * Redacts known secrets even when a secret spans across streamed log chunk boundaries.
 */
export class ChunkedSecretRedactor {
  private tail = "";
  private readonly secrets: readonly string[];
  private readonly maxLen: number;

  constructor(secrets: readonly string[]) {
    this.secrets = secrets.filter((s) => s.length >= 4);
    this.maxLen = this.secrets.reduce((m, s) => Math.max(m, s.length), 0);
  }

  push(chunk: string): string {
    const combined = this.tail + chunk;
    let redacted = combined;
    for (const secret of this.secrets) {
      if (redacted.includes(secret)) {
        redacted = redacted.split(secret).join("[REDACTED_SECRET]");
      }
    }
    const keep = Math.min(Math.max(this.maxLen - 1, 0), redacted.length);
    this.tail = keep > 0 ? redacted.slice(-keep) : "";
    return keep > 0 ? redacted.slice(0, -keep) : redacted;
  }

  flush(): string {
    let out = this.tail;
    this.tail = "";
    for (const secret of this.secrets) {
      if (out.includes(secret)) {
        out = out.split(secret).join("[REDACTED_SECRET]");
      }
    }
    return out;
  }
}

export const BuildRequestSubmitSchema = z
  .object({
    spec: BuildSpecSchema,
    dirtyBufferDecision: z
      .enum(["clean", "save-all-and-build", "build-last-saved"])
      .default("clean"),
  })
  .strict();
