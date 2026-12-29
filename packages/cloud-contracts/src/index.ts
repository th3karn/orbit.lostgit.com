import { z } from "zod";

export const DEPLOYMENT_MODES = [
  "LOCAL_DEVELOPMENT",
  "SELF_HOSTED_TRUSTED",
  "MANAGED_MULTI_TENANT",
] as const;
export type DeploymentMode = (typeof DEPLOYMENT_MODES)[number];

export const ISOLATION_MODELS = [
  "none-simulated",
  "docker-rootless",
  "docker-runc",
  "gvisor",
  "microvm",
] as const;
export type IsolationModel = (typeof ISOLATION_MODELS)[number];

export const DESIRED_WORKSPACE_STATES = ["RUNNING", "STOPPED", "DELETED"] as const;
export type DesiredWorkspaceState = (typeof DESIRED_WORKSPACE_STATES)[number];

export const OBSERVED_WORKSPACE_STATES = [
  "DRAFT",
  "REQUESTED",
  "QUEUED",
  "RESERVING",
  "PROVISIONING",
  "PREPARING_STORAGE",
  "FETCHING_SOURCE",
  "PREPARING_RUNTIME",
  "INSTALLING_DEPENDENCIES",
  "READY",
  "RUNNING",
  "PAUSING",
  "SLEEPING",
  "STOPPING",
  "STOPPED",
  "RESTORING",
  "SNAPSHOTTING",
  "FAILED",
  "RECOVERY_REQUIRED",
  "DELETING",
  "DELETED",
  "UNKNOWN",
] as const;
export type ObservedWorkspaceState = (typeof OBSERVED_WORKSPACE_STATES)[number];

export const WORKSPACE_TRANSITIONS: Readonly<
  Record<ObservedWorkspaceState, readonly ObservedWorkspaceState[]>
> = {
  DRAFT: ["REQUESTED", "DELETING"],
  REQUESTED: ["QUEUED", "FAILED", "DELETING"],
  QUEUED: ["RESERVING", "FAILED", "STOPPED", "DELETING"],
  RESERVING: ["PROVISIONING", "FAILED", "STOPPED"],
  PROVISIONING: ["PREPARING_STORAGE", "FAILED", "RECOVERY_REQUIRED", "STOPPING"],
  PREPARING_STORAGE: ["FETCHING_SOURCE", "FAILED", "RECOVERY_REQUIRED", "STOPPING"],
  FETCHING_SOURCE: ["PREPARING_RUNTIME", "FAILED", "RECOVERY_REQUIRED", "STOPPING"],
  PREPARING_RUNTIME: [
    "INSTALLING_DEPENDENCIES",
    "READY",
    "FAILED",
    "RECOVERY_REQUIRED",
    "STOPPING",
  ],
  INSTALLING_DEPENDENCIES: ["READY", "FAILED", "RECOVERY_REQUIRED", "STOPPING"],
  READY: ["RUNNING", "PAUSING", "STOPPING", "SNAPSHOTTING", "DELETING"],
  RUNNING: ["PAUSING", "SLEEPING", "STOPPING", "SNAPSHOTTING", "FAILED", "RECOVERY_REQUIRED"],
  PAUSING: ["SLEEPING", "STOPPED", "FAILED"],
  SLEEPING: ["RESTORING", "STOPPED", "DELETING"],
  STOPPING: ["STOPPED", "FAILED", "RECOVERY_REQUIRED"],
  STOPPED: ["RESTORING", "QUEUED", "SNAPSHOTTING", "DELETING"],
  RESTORING: ["READY", "RUNNING", "FAILED", "RECOVERY_REQUIRED"],
  SNAPSHOTTING: ["READY", "RUNNING", "STOPPED", "FAILED"],
  FAILED: ["QUEUED", "RECOVERY_REQUIRED", "STOPPED", "DELETING"],
  RECOVERY_REQUIRED: ["STOPPED", "DELETING", "QUEUED"],
  DELETING: ["DELETED", "RECOVERY_REQUIRED"],
  DELETED: [],
  UNKNOWN: ["RECOVERY_REQUIRED", "STOPPED", "RUNNING"],
};

export function canTransitionWorkspaceState(
  from: ObservedWorkspaceState,
  to: ObservedWorkspaceState,
): boolean {
  return WORKSPACE_TRANSITIONS[from].includes(to);
}

export const WORKSPACE_JOB_TYPES = [
  "WORKSPACE_PROVISION",
  "WORKSPACE_START",
  "WORKSPACE_STOP",
  "WORKSPACE_RESTART",
  "WORKSPACE_SLEEP",
  "WORKSPACE_RESUME",
  "WORKSPACE_DELETE",
  "WORKSPACE_RECONCILE",
  "WORKSPACE_CHECKOUT",
  "DEPENDENCY_PREPARE",
  "SNAPSHOT_CREATE",
  "SNAPSHOT_RESTORE",
  "SNAPSHOT_DELETE",
  "RESOURCE_SAMPLE",
  "RESOURCE_RECONCILE",
  "VOLUME_RECONCILE",
  "CACHE_MAINTENANCE_REVIEW",
] as const;
export type WorkspaceJobType = (typeof WORKSPACE_JOB_TYPES)[number];

export const CACHE_ISOLATION_SCOPES = [
  "PUBLIC_VERIFIED_PACKAGE_CACHE",
  "TENANT_PRIVATE_PACKAGE_CACHE",
  "WORKSPACE_PRIVATE_CACHE",
  "DISPOSABLE_INSTALLATION_CACHE",
] as const;
export type CacheIsolationScope = (typeof CACHE_ISOLATION_SCOPES)[number];

export const SNAPSHOT_STATES = [
  "REQUESTED",
  "QUEUED",
  "PREPARING",
  "CAPTURING",
  "UPLOADING",
  "VERIFYING",
  "AVAILABLE",
  "FAILED",
  "RESTORING",
  "DELETING",
  "DELETED",
] as const;
export type SnapshotState = (typeof SNAPSHOT_STATES)[number];

export const SNAPSHOT_CONSISTENCY_MODES = [
  "crash-consistent",
  "quiesced-filesystem",
  "application-consistent",
] as const;

export const RECONCILIATION_SEVERITIES = [
  "INFORMATIONAL",
  "WARNING",
  "RECOVERABLE",
  "MANUAL_REVIEW_REQUIRED",
  "CRITICAL",
] as const;
export type ReconciliationSeverity = (typeof RECONCILIATION_SEVERITIES)[number];

export const RESOURCE_PROFILE_IDS = ["STARTER", "STANDARD", "PERFORMANCE", "PROFESSIONAL"] as const;
export type ResourceProfileId = (typeof RESOURCE_PROFILE_IDS)[number];

export interface WorkspaceResourceProfile {
  readonly id: ResourceProfileId;
  readonly displayName: string;
  readonly vcpu: number;
  readonly memoryMiB: number;
  readonly persistentStorageGiB: number;
  readonly tempStorageGiB: number;
  readonly pidsLimit: number;
  readonly maxConcurrentWorkspaces: number;
  readonly idleTimeoutMinutes: number;
  readonly notes: string;
}

/**
 * Configurable development defaults (explicit MiB/GiB units; NOT commercial pricing plans).
 */
export const DEFAULT_RESOURCE_PROFILES: readonly WorkspaceResourceProfile[] = [
  {
    id: "STARTER",
    displayName: "Starter (Dev Default)",
    vcpu: 1,
    memoryMiB: 2048,
    persistentStorageGiB: 5,
    tempStorageGiB: 1,
    pidsLimit: 256,
    maxConcurrentWorkspaces: 1,
    idleTimeoutMinutes: 15,
    notes: "Configurable development default; not a commercial plan.",
  },
  {
    id: "STANDARD",
    displayName: "Standard (Dev Default)",
    vcpu: 2,
    memoryMiB: 4096,
    persistentStorageGiB: 15,
    tempStorageGiB: 2,
    pidsLimit: 512,
    maxConcurrentWorkspaces: 2,
    idleTimeoutMinutes: 30,
    notes: "Configurable development default; not a commercial plan.",
  },
  {
    id: "PERFORMANCE",
    displayName: "Performance (Dev Default)",
    vcpu: 4,
    memoryMiB: 8192,
    persistentStorageGiB: 30,
    tempStorageGiB: 4,
    pidsLimit: 1024,
    maxConcurrentWorkspaces: 3,
    idleTimeoutMinutes: 60,
    notes: "Configurable development default; not a commercial plan.",
  },
  {
    id: "PROFESSIONAL",
    displayName: "Professional (Dev Default)",
    vcpu: 8,
    memoryMiB: 16384,
    persistentStorageGiB: 60,
    tempStorageGiB: 8,
    pidsLimit: 2048,
    maxConcurrentWorkspaces: 5,
    idleTimeoutMinutes: 120,
    notes: "Configurable development default; not a commercial plan.",
  },
] as const;

export const RUNTIME_TEMPLATE_IDS = [
  "NODE_JS",
  "NEXT_JS",
  "REACT_VITE",
  "EXPRESS",
  "MERN",
  "TYPESCRIPT",
  "PNPM_WORKSPACE",
  "CUSTOM_REVIEW_REQUIRED",
] as const;
export type RuntimeTemplateId = (typeof RUNTIME_TEMPLATE_IDS)[number];

export interface RuntimeTemplate {
  readonly id: RuntimeTemplateId;
  readonly version: string;
  readonly displayName: string;
  readonly description: string;
  readonly supportedNodeVersions: readonly string[];
  readonly supportedPackageManagers: readonly ("npm" | "pnpm" | "yarn" | "bun")[];
  readonly approvedImageRef: string | null;
  readonly compatibleArchitectures: readonly ("amd64" | "arm64")[];
  readonly minimumProfile: ResourceProfileId;
  readonly supported: boolean;
  readonly securityLimitations: readonly string[];
}

export const APPROVED_RUNTIME_TEMPLATES: readonly RuntimeTemplate[] = [
  {
    id: "NODE_JS",
    version: "1.0.0",
    displayName: "Node.js",
    description: "Baseline Node.js runtime environment for backend and CLI projects.",
    supportedNodeVersions: ["20", "22"],
    supportedPackageManagers: ["npm", "pnpm", "yarn"],
    approvedImageRef: "node:22-bookworm-slim",
    compatibleArchitectures: ["amd64", "arm64"],
    minimumProfile: "STARTER",
    supported: true,
    securityLimitations: ["Image digest must be pinned before production multi-tenant deployment."],
  },
  {
    id: "NEXT_JS",
    version: "1.0.0",
    displayName: "Next.js",
    description: "Full-stack React/Next.js template with memory headroom for compiler builds.",
    supportedNodeVersions: ["20", "22"],
    supportedPackageManagers: ["npm", "pnpm", "yarn"],
    approvedImageRef: "node:22-bookworm-slim",
    compatibleArchitectures: ["amd64", "arm64"],
    minimumProfile: "STANDARD",
    supported: true,
    securityLimitations: ["No public preview origin configured in Phase 10."],
  },
  {
    id: "REACT_VITE",
    version: "1.0.0",
    displayName: "React + Vite",
    description: "Frontend Vite development template.",
    supportedNodeVersions: ["20", "22"],
    supportedPackageManagers: ["npm", "pnpm", "yarn"],
    approvedImageRef: "node:22-bookworm-slim",
    compatibleArchitectures: ["amd64", "arm64"],
    minimumProfile: "STARTER",
    supported: true,
    securityLimitations: ["Static analysis only when container runtime is unavailable."],
  },
  {
    id: "EXPRESS",
    version: "1.0.0",
    displayName: "Express API",
    description: "Node.js Express backend service environment.",
    supportedNodeVersions: ["20", "22"],
    supportedPackageManagers: ["npm", "pnpm", "yarn"],
    approvedImageRef: "node:22-bookworm-slim",
    compatibleArchitectures: ["amd64", "arm64"],
    minimumProfile: "STARTER",
    supported: true,
    securityLimitations: ["No external port publication by default."],
  },
  {
    id: "MERN",
    version: "1.0.0",
    displayName: "MERN Stack",
    description: "Multi-package JavaScript/TypeScript environment (external database required).",
    supportedNodeVersions: ["20", "22"],
    supportedPackageManagers: ["npm", "pnpm", "yarn"],
    approvedImageRef: "node:22-bookworm-slim",
    compatibleArchitectures: ["amd64", "arm64"],
    minimumProfile: "STANDARD",
    supported: true,
    securityLimitations: ["Does not auto-provision production MongoDB instances."],
  },
  {
    id: "TYPESCRIPT",
    version: "1.0.0",
    displayName: "TypeScript Library",
    description: "Strict TypeScript tooling and test environment.",
    supportedNodeVersions: ["20", "22"],
    supportedPackageManagers: ["npm", "pnpm", "yarn"],
    approvedImageRef: "node:22-bookworm-slim",
    compatibleArchitectures: ["amd64", "arm64"],
    minimumProfile: "STARTER",
    supported: true,
    securityLimitations: ["Lifecycle scripts disabled by default during preparation."],
  },
  {
    id: "PNPM_WORKSPACE",
    version: "1.0.0",
    displayName: "pnpm Monorepo",
    description: "Workspace-aware environment with tenant-private pnpm store isolation.",
    supportedNodeVersions: ["20", "22"],
    supportedPackageManagers: ["pnpm"],
    approvedImageRef: "node:22-bookworm-slim",
    compatibleArchitectures: ["amd64", "arm64"],
    minimumProfile: "STANDARD",
    supported: true,
    securityLimitations: [
      "Shared writable global pnpm store across unrelated tenants is prohibited.",
    ],
  },
  {
    id: "CUSTOM_REVIEW_REQUIRED",
    version: "1.0.0",
    displayName: "Custom Toolchain (Review Required)",
    description: "Arbitrary Dockerfiles or custom native toolchains require separate review.",
    supportedNodeVersions: [],
    supportedPackageManagers: [],
    approvedImageRef: null,
    compatibleArchitectures: [],
    minimumProfile: "STANDARD",
    supported: false,
    securityLimitations: ["Unsupported in Phase 10; arbitrary user container images are rejected."],
  },
] as const;

export interface RuntimeCapabilities {
  readonly providerId: string;
  readonly available: boolean;
  readonly simulated: boolean;
  readonly isolationModel: IsolationModel;
  readonly cpuEnforcement: boolean;
  readonly memoryEnforcement: boolean;
  readonly pidsLimitEnforcement: boolean;
  readonly storageQuotaEnforcement: boolean;
  readonly persistentStorage: boolean;
  readonly networkIsolationEnforced: boolean;
  readonly snapshotSupport: boolean;
  readonly healthMonitoring: boolean;
  readonly architectures: readonly ("amd64" | "arm64")[];
  readonly reason: string | null;
}

export interface AdmissionDecision {
  readonly allowed: boolean;
  readonly mode: DeploymentMode;
  readonly providerId: string;
  readonly blockers: readonly string[];
  readonly warnings: readonly string[];
}

/**
 * Capability-based runtime admission guard.
 * STRICTLY refuses silent fallback from strong multi-tenant isolation to ordinary containers.
 */
export function evaluateRuntimeAdmission(params: {
  readonly mode: DeploymentMode;
  readonly capabilities: RuntimeCapabilities;
  readonly templateId: RuntimeTemplateId;
  readonly allowSimulatedInTests?: boolean;
}): AdmissionDecision {
  const { mode, capabilities, templateId, allowSimulatedInTests = false } = params;
  const blockers: string[] = [];
  const warnings: string[] = [];

  const template = APPROVED_RUNTIME_TEMPLATES.find((t) => t.id === templateId);
  if (!template || !template.supported || !template.approvedImageRef) {
    blockers.push(`Runtime template "${templateId}" is not supported for automatic provisioning.`);
  }

  if (!capabilities.available) {
    blockers.push(
      capabilities.reason ?? `Runtime provider "${capabilities.providerId}" is unavailable.`,
    );
  }

  if (capabilities.simulated && !allowSimulatedInTests) {
    blockers.push("Simulated test provider cannot be admitted for real workspace execution.");
  }

  if (mode === "MANAGED_MULTI_TENANT") {
    if (capabilities.isolationModel !== "gvisor" && capabilities.isolationModel !== "microvm") {
      blockers.push(
        `MANAGED_MULTI_TENANT requires verified gvisor or microvm isolation (found: ${capabilities.isolationModel}). Silent fallback to ordinary containers is forbidden.`,
      );
    }
    if (
      !capabilities.cpuEnforcement ||
      !capabilities.memoryEnforcement ||
      !capabilities.pidsLimitEnforcement
    ) {
      blockers.push("MANAGED_MULTI_TENANT requires enforced CPU, memory, and PID limits.");
    }
    if (!capabilities.storageQuotaEnforcement) {
      blockers.push(
        "MANAGED_MULTI_TENANT requires enforced storage quotas (usage reporting alone is insufficient).",
      );
    }
    if (!capabilities.networkIsolationEnforced) {
      blockers.push("MANAGED_MULTI_TENANT requires enforced network policy isolation.");
    }
  } else if (mode === "SELF_HOSTED_TRUSTED") {
    warnings.push(
      "SELF_HOSTED_TRUSTED is intended for explicitly trusted developer projects only and does not provide hostile multi-tenant isolation.",
    );
    if (!capabilities.cpuEnforcement || !capabilities.memoryEnforcement) {
      blockers.push("SELF_HOSTED_TRUSTED requires explicit CPU and memory constraints.");
    }
  }

  return {
    allowed: blockers.length === 0,
    mode,
    providerId: capabilities.providerId,
    blockers,
    warnings,
  };
}

/**
 * Phase 11 Preview Gateway Contract — mandates an isolated origin separate from https://orbit.lostgit.com.
 */
export const PreviewRouteContractSchema = z.object({
  workspaceId: z.string().uuid(),
  internalPort: z.number().int().min(1024).max(65535),
  protocol: z.enum(["http", "https", "ws"]).default("http"),
  visibility: z.enum(["private", "organization"]).default("private"),
  requiresAuth: z.literal(true),
  runtimeGeneration: z.number().int().min(1),
  status: z.enum(["OFFLINE", "STARTING", "READY", "PLANNED_PHASE_11"]),
  isolatedOriginRequired: z.literal(true),
  lastActivityAt: z.string().datetime().nullable(),
});
export type PreviewRouteContract = z.infer<typeof PreviewRouteContractSchema>;

export const WorkspaceSecretRefCreateSchema = z
  .object({
    name: z
      .string()
      .trim()
      .regex(/^[A-Z][A-Z0-9_]{1,63}$/, "Secret name must be UPPER_SNAKE_CASE"),
    scope: z.enum(["runtime_only"]).default("runtime_only"),
  })
  .strict();

export const CreateSnapshotSchema = z
  .object({
    snapshotType: z.enum(["manual", "pre-destructive"]).default("manual"),
    label: z.string().trim().min(1).max(80).optional(),
  })
  .strict();

export const WorkspaceDeletionConfirmSchema = z
  .object({
    planDigest: z.string().min(8).max(128),
    confirmationPhrase: z.literal("DELETE WORKSPACE"),
  })
  .strict();

export const WorkspaceUsageSampleSchema = z.object({
  workspaceId: z.string().uuid(),
  runtimeGeneration: z.number().int().min(1),
  sampledAt: z.string().datetime(),
  requestedVcpu: z.number().positive(),
  reservedVcpu: z.number().nonnegative(),
  measuredCpuMillis: z.number().nonnegative().nullable(),
  allocatedMemoryMiB: z.number().positive(),
  measuredMemoryMiB: z.number().nonnegative().nullable(),
  persistentStorageUsedMiB: z.number().nonnegative().nullable(),
  quality: z.enum(["MEASURED", "ESTIMATED", "UNAVAILABLE"]),
});
export type WorkspaceUsageSample = z.infer<typeof WorkspaceUsageSampleSchema>;

const ESC = String.fromCharCode(0x1b);
const BEL = String.fromCharCode(0x07);
const OSC_SEQUENCE_RE = new RegExp(`${ESC}\\][^${BEL}]*(?:${BEL}|${ESC}\\\\)`, "g");
const CSI_SEQUENCE_RE = new RegExp(`${ESC}\\[[0-9;?]*[ -/]*[@-~]`, "g");

export function sanitizeTerminalOutput(raw: string): string {
  // Strip ANSI escape / OSC sequences before rendering untrusted workspace output in dashboards.
  return raw.replace(OSC_SEQUENCE_RE, "").replace(CSI_SEQUENCE_RE, "");
}

export function resolveCloudDeploymentConfig(env: Readonly<Record<string, string | undefined>>): {
  readonly mode: DeploymentMode;
  readonly provider: string;
  readonly objectStorageConfigured: boolean;
  readonly previewBaseDomainConfigured: boolean;
} {
  const rawMode = env["ORBIT_CLOUD_DEPLOYMENT_MODE"]?.trim();
  const mode: DeploymentMode =
    rawMode === "SELF_HOSTED_TRUSTED" || rawMode === "MANAGED_MULTI_TENANT"
      ? rawMode
      : "LOCAL_DEVELOPMENT";

  return {
    mode,
    provider: env["ORBIT_RUNTIME_PROVIDER"]?.trim() || "docker-local",
    objectStorageConfigured: Boolean(
      env["ORBIT_OBJECT_STORAGE_ENDPOINT"]?.trim() &&
      env["ORBIT_OBJECT_STORAGE_BUCKET"]?.trim() &&
      env["ORBIT_OBJECT_STORAGE_ACCESS_KEY_ID"]?.trim() &&
      env["ORBIT_OBJECT_STORAGE_SECRET_ACCESS_KEY"]?.trim(),
    ),
    previewBaseDomainConfigured: Boolean(env["ORBIT_PREVIEW_BASE_DOMAIN"]?.trim()),
  };
}
