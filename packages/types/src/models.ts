import { z } from "zod";

export const ORBIT_REPORT_SCHEMA_VERSION = "1.0.0" as const;

export const PACKAGE_MANAGERS = ["npm", "pnpm", "yarn", "bun", "unknown"] as const;
export type PackageManager = (typeof PACKAGE_MANAGERS)[number];
export const PackageManagerSchema = z.enum(PACKAGE_MANAGERS);

export const FRAMEWORKS = [
  "Next.js",
  "React",
  "Vite",
  "Express",
  "NestJS",
  "Node.js",
  "Vue",
  "Nuxt",
  "Angular",
  "Svelte",
  "SvelteKit",
  "Astro",
  "Remix",
  "Electron",
  "Tauri",
  "Unknown",
] as const;
export type Framework = (typeof FRAMEWORKS)[number];
export type ProjectFramework = Framework;
export const FrameworkSchema = z.enum(FRAMEWORKS);

export const PROJECT_TECHNOLOGIES = [
  "TypeScript",
  "Tailwind CSS",
  "Turborepo",
  "Prisma",
  "Vitest",
  "Jest",
  "Playwright",
  "ESLint",
  "Webpack",
  "ESBuild",
] as const;
export type ProjectTechnology = (typeof PROJECT_TECHNOLOGIES)[number];
export const ProjectTechnologySchema = z.enum(PROJECT_TECHNOLOGIES);

export const PROJECT_TYPES = [
  "application",
  "library",
  "monorepo-root",
  "workspace-package",
  "unknown",
] as const;
export type ProjectType = (typeof PROJECT_TYPES)[number];
export const ProjectTypeSchema = z.enum(PROJECT_TYPES);

export const PROJECT_STATUSES = [
  "active",
  "missing-dependencies",
  "malformed-manifest",
  "conflicting-lockfiles",
  "hibernated",
] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];
export const ProjectStatusSchema = z.enum(PROJECT_STATUSES);

export const MEASUREMENT_AVAILABILITY = [
  "measured",
  "estimated",
  "partial",
  "unavailable",
  "unsupported",
  "skipped",
] as const;
export type MeasurementAvailability = (typeof MEASUREMENT_AVAILABILITY)[number];
export type MeasurementStatus = MeasurementAvailability;
export const MeasurementAvailabilitySchema = z.enum(MEASUREMENT_AVAILABILITY);

export const STORAGE_ARTIFACT_CATEGORIES = ["dependencies", "cache", "build"] as const;
export type StorageArtifactCategory = (typeof STORAGE_ARTIFACT_CATEGORIES)[number];
export const StorageArtifactCategorySchema = z.enum(STORAGE_ARTIFACT_CATEGORIES);

export const CACHE_CATEGORIES = [
  "dependencies",
  "framework-cache",
  "compiler-cache",
  "test-artifacts",
  "generated-output",
  "unknown-generated",
] as const;
export type CacheCategory = (typeof CACHE_CATEGORIES)[number];
export const CacheCategorySchema = z.enum(CACHE_CATEGORIES);

export const ORBIT_ERROR_CODES = [
  "INVALID_ARGUMENT",
  "INVALID_CONFIGURATION",
  "PATH_NOT_FOUND",
  "PATH_NOT_DIRECTORY",
  "PERMISSION_DENIED",
  "INVALID_MANIFEST",
  "MANIFEST_TOO_LARGE",
  "FILESYSTEM_ERROR",
  "UNSUPPORTED_PLATFORM",
  "SCAN_CANCELLED",
  "PARTIAL_SCAN",
  "MEASUREMENT_UNAVAILABLE",
  "PACKAGE_MANAGER_CONFLICT",
  "OPERATION_CONFLICT",
  "AUTHORIZATION_REQUIRED",
  "UNSAFE_CANDIDATE",
  "STALE_PLAN",
  "PROTECTED_PROJECT",
  "RECOVERY_REQUIRED",
  "UNEXPECTED_ERROR",
] as const;
export type OrbitErrorCode = (typeof ORBIT_ERROR_CODES)[number];

export interface OrbitSerializedError {
  code: OrbitErrorCode;
  message: string;
  recoverable: boolean;
  operation: string;
  safeContext?: Record<string, string | number | boolean | null> | undefined;
}

export class OrbitError extends Error {
  readonly code: OrbitErrorCode;
  readonly recoverable: boolean;
  readonly operation: string;
  readonly safeContext?: Record<string, string | number | boolean | null> | undefined;

  constructor(options: {
    code: OrbitErrorCode;
    message: string;
    recoverable?: boolean;
    operation?: string;
    safeContext?: Record<string, string | number | boolean | null>;
    cause?: unknown;
  }) {
    super(options.message, options.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = "OrbitError";
    this.code = options.code;
    this.recoverable = options.recoverable ?? false;
    this.operation = options.operation ?? "orbit";
    this.safeContext = options.safeContext;
  }

  toJSON(): OrbitSerializedError {
    return {
      code: this.code,
      message: this.message,
      recoverable: this.recoverable,
      operation: this.operation,
      ...(this.safeContext ? { safeContext: this.safeContext } : {}),
    };
  }
}

export type ProjectId = string;
export type DependencyCategory =
  "dependencies" | "devDependencies" | "peerDependencies" | "optionalDependencies";

export interface DependencyVersion {
  raw: string;
  exact: string | null;
  kind?: "exact" | "semver" | "workspace" | "local" | "git" | "alias" | "tag" | undefined;
  isWorkspaceProtocol: boolean;
  isLocalPath: boolean;
  isGitDependency?: boolean | undefined;
  isAlias?: boolean | undefined;
}

export const DependencyVersionSchema: z.ZodType<DependencyVersion> = z.object({
  raw: z.string(),
  exact: z.string().nullable(),
  kind: z.enum(["exact", "semver", "workspace", "local", "git", "alias", "tag"]).optional(),
  isWorkspaceProtocol: z.boolean(),
  isLocalPath: z.boolean(),
  isGitDependency: z.boolean().optional(),
  isAlias: z.boolean().optional(),
});

export interface Dependency {
  name: string;
  section: DependencyCategory;
  version: DependencyVersion;
}

export const DependencySchema: z.ZodType<Dependency> = z.object({
  name: z.string(),
  section: z.enum(["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"]),
  version: DependencyVersionSchema,
});

export interface DependencyGraph {
  rootProjectId: ProjectId;
  packageManager: PackageManager;
  directDependencies: Dependency[];
  resolutionSupported: boolean;
  note: string;
}

export interface ProjectManifest {
  name: string | null;
  version: string | null;
  private: boolean | null;
  packageManager: string | null;
  enginesNode: string | null;
  workspaces: string[];
  dependencyCount: number;
  devDependencyCount: number;
  peerDependencyCount: number;
  optionalDependencyCount: number;
}

export interface PackageManagerVersion {
  manager: PackageManager;
  version: string | null;
  available: boolean;
}

export interface LockfileInfo {
  path: string;
  filename: string;
  manager: PackageManager;
}

export interface PackageManagerInfo {
  manager: PackageManager;
  declaredPackageManager: string | null;
  lockfiles: LockfileInfo[];
  conflicts: string[];
  suggestedInstallCommands: string[];
}

export interface FileIdentity {
  deviceId: string | null;
  inode: string | null;
  identityKey: string | null;
  nlink: string;
  logicalBytes: number;
  allocatedPhysicalBytes: number | null;
}

export interface StorageMeasurement {
  logicalBytes: number | null;
  uniqueFileIdentityBytes: number | null;
  allocatedFilesystemBytes: number | null;
  estimatedDuplicateBytes: number | null;
  estimatedReclaimableBytes: number | null;
  confirmedRecoveredBytes: number;
  status: MeasurementAvailability;
}

export interface DirectoryUsage {
  name: string;
  path: string;
  category: StorageArtifactCategory;
  detailedCategory?: CacheCategory | undefined;
  exists: boolean;
  logicalBytes: number | null;
  uniqueContentEstimateBytes: number | null;
  allocatedPhysicalBytes: number | null;
  potentiallyReclaimableBytes: number | null;
  fileCount: number;
  directoryCount: number;
  skippedCount?: number | undefined;
  hardLinkedFileCount: number;
  availability: MeasurementAvailability;
  unavailableReason: string | null;
  errors: string[];
}

export const DirectoryUsageSchema: z.ZodType<DirectoryUsage> = z.object({
  name: z.string(),
  path: z.string(),
  category: StorageArtifactCategorySchema,
  detailedCategory: CacheCategorySchema.optional(),
  exists: z.boolean(),
  logicalBytes: z.number().nonnegative().nullable(),
  uniqueContentEstimateBytes: z.number().nonnegative().nullable(),
  allocatedPhysicalBytes: z.number().nonnegative().nullable(),
  potentiallyReclaimableBytes: z.number().nonnegative().nullable(),
  fileCount: z.number().int().nonnegative(),
  directoryCount: z.number().int().nonnegative(),
  skippedCount: z.number().int().nonnegative().optional(),
  hardLinkedFileCount: z.number().int().nonnegative(),
  availability: MeasurementAvailabilitySchema,
  unavailableReason: z.string().nullable(),
  errors: z.array(z.string()),
});

export interface WorkspaceMembership {
  isWorkspaceRoot: boolean;
  isWorkspaceMember: boolean;
  rootProjectId: string | null;
  rootPath: string | null;
  workspacePatterns: string[];
}
export type WorkspaceInfo = WorkspaceMembership;

export const WorkspaceMembershipSchema: z.ZodType<WorkspaceMembership> = z.object({
  isWorkspaceRoot: z.boolean(),
  isWorkspaceMember: z.boolean(),
  rootProjectId: z.string().nullable(),
  rootPath: z.string().nullable(),
  workspacePatterns: z.array(z.string()),
});

export interface Project {
  id: ProjectId;
  name: string;
  path: string;
  canonicalPath?: string | undefined;
  displayPath?: string | undefined;
  projectType: ProjectType;
  status: ProjectStatus;
  frameworks: Framework[];
  technologies?: ProjectTechnology[] | undefined;
  packageManager: PackageManager;
  declaredPackageManager: string | null;
  lockfilePaths: string[];
  dependencyCount: number | null;
  devDependencyCount: number | null;
  peerDependencyCount?: number | null | undefined;
  optionalDependencyCount?: number | null | undefined;
  nodeEngines: string | null;
  hasNodeModules: boolean;
  logicalDependencyBytes: number | null;
  logicalCacheBytes: number | null;
  logicalBuildBytes: number | null;
  physicalSizeBytes: number | null;
  physicalSizeStatus: MeasurementAvailability;
  physicalSizeNote: string | null;
  directories: DirectoryUsage[];
  lastModifiedAt: string | null;
  hasGitRepository: boolean;
  workspaceMembership: WorkspaceMembership;
  scannedAt: string;
  scanCompleteness?: "complete" | "partial" | "cancelled" | undefined;
  warnings: string[];
}

export const ProjectSchema: z.ZodType<Project> = z.object({
  id: z.string(),
  name: z.string(),
  path: z.string(),
  canonicalPath: z.string().optional(),
  displayPath: z.string().optional(),
  projectType: ProjectTypeSchema,
  status: ProjectStatusSchema,
  frameworks: z.array(FrameworkSchema).min(1),
  technologies: z.array(ProjectTechnologySchema).optional(),
  packageManager: PackageManagerSchema,
  declaredPackageManager: z.string().nullable(),
  lockfilePaths: z.array(z.string()),
  dependencyCount: z.number().int().nonnegative().nullable(),
  devDependencyCount: z.number().int().nonnegative().nullable(),
  peerDependencyCount: z.number().int().nonnegative().nullable().optional(),
  optionalDependencyCount: z.number().int().nonnegative().nullable().optional(),
  nodeEngines: z.string().nullable(),
  hasNodeModules: z.boolean(),
  logicalDependencyBytes: z.number().nonnegative().nullable(),
  logicalCacheBytes: z.number().nonnegative().nullable(),
  logicalBuildBytes: z.number().nonnegative().nullable(),
  physicalSizeBytes: z.number().nonnegative().nullable(),
  physicalSizeStatus: MeasurementAvailabilitySchema,
  physicalSizeNote: z.string().nullable(),
  directories: z.array(DirectoryUsageSchema),
  lastModifiedAt: z.string().nullable(),
  hasGitRepository: z.boolean(),
  workspaceMembership: WorkspaceMembershipSchema,
  scannedAt: z.string(),
  scanCompleteness: z.enum(["complete", "partial", "cancelled"]).optional(),
  warnings: z.array(z.string()),
});

export interface ScanError {
  path: string;
  code: string;
  message: string;
  recoverable: boolean;
}
export type ScanDiagnostic = ScanError;

export const ScanErrorSchema: z.ZodType<ScanError> = z.object({
  path: z.string(),
  code: z.string(),
  message: z.string(),
  recoverable: z.boolean(),
});

export interface ScanProgress {
  phase: "discovering" | "analyzing" | "measuring" | "completed" | "cancelled";
  visitedDirectories: number;
  discoveredProjects: number;
  measuredProjects: number;
  currentPath: string;
}

export const ScanProgressSchema: z.ZodType<ScanProgress> = z.object({
  phase: z.enum(["discovering", "analyzing", "measuring", "completed", "cancelled"]),
  visitedDirectories: z.number().int().nonnegative(),
  discoveredProjects: z.number().int().nonnegative(),
  measuredProjects: z.number().int().nonnegative(),
  currentPath: z.string(),
});

export interface ScanOptionsInput {
  root: string;
  maxDepth?: number | undefined;
  concurrency?: number | undefined;
  measureStorage?: boolean | undefined;
  followSymlinks?: boolean | undefined;
  excludeDirs?: string[] | undefined;
}

export interface ScanRequest {
  roots: string[];
  maxDepth?: number | undefined;
  concurrency?: number | undefined;
  measureStorage?: boolean | undefined;
  followSymlinks?: boolean | undefined;
  excludeDirs?: string[] | undefined;
  signal?: AbortSignal;
  onProgress?: (progress: ScanProgress) => void;
}

export interface ScanOptions {
  root: string;
  maxDepth: number;
  concurrency: number;
  measureStorage: boolean;
  followSymlinks: boolean;
  excludeDirs?: string[] | undefined;
  signal?: AbortSignal;
  onProgress?: (progress: ScanProgress) => void;
}

export const ScanOptionsSchema = z.object({
  root: z.string().min(1, "Scan root directory must be non-empty."),
  maxDepth: z.number().int().min(0).max(64).default(8),
  concurrency: z.number().int().min(1).max(64).default(8),
  measureStorage: z.boolean().default(true),
  followSymlinks: z.boolean().default(false),
  excludeDirs: z.array(z.string()).optional(),
});

export const ScanRequestSchema = z.object({
  roots: z.array(z.string().min(1)).min(1, "At least one root directory is required."),
  maxDepth: z.number().int().min(0).max(64).default(8),
  concurrency: z.number().int().min(1).max(64).default(8),
  measureStorage: z.boolean().default(true),
  followSymlinks: z.boolean().default(false),
  excludeDirs: z.array(z.string()).optional(),
});

export interface StorageReport {
  schemaVersion?: typeof ORBIT_REPORT_SCHEMA_VERSION | undefined;
  rootPath: string;
  generatedAt: string;
  totalProjects: number;
  activeProjects: number;
  missingDependencyProjects: number;
  projectsMeasured?: number | undefined;
  projectsPartiallyMeasured?: number | undefined;
  logicalTotalBytes: number | null;
  logicalDependencyBytes: number | null;
  logicalCacheBytes: number | null;
  logicalBuildBytes: number | null;
  uniqueContentEstimateBytes: number | null;
  allocatedPhysicalBytes: number | null;
  potentiallyReclaimableBytes: number | null;
  confirmedRecoveredBytes: number;
  fileCount?: number | undefined;
  directoryCount?: number | undefined;
  skippedEntries?: number | undefined;
  failedEntries?: number | undefined;
  sharedFileCount: number;
  deduplicatedIdentityCount: number;
  physicalMeasurementStatus: MeasurementAvailability;
  limitations: string[];
}

export const StorageReportSchema: z.ZodType<StorageReport> = z.object({
  schemaVersion: z.literal(ORBIT_REPORT_SCHEMA_VERSION).optional(),
  rootPath: z.string(),
  generatedAt: z.string(),
  totalProjects: z.number().int().nonnegative(),
  activeProjects: z.number().int().nonnegative(),
  missingDependencyProjects: z.number().int().nonnegative(),
  projectsMeasured: z.number().int().nonnegative().optional(),
  projectsPartiallyMeasured: z.number().int().nonnegative().optional(),
  logicalTotalBytes: z.number().nonnegative().nullable(),
  logicalDependencyBytes: z.number().nonnegative().nullable(),
  logicalCacheBytes: z.number().nonnegative().nullable(),
  logicalBuildBytes: z.number().nonnegative().nullable(),
  uniqueContentEstimateBytes: z.number().nonnegative().nullable(),
  allocatedPhysicalBytes: z.number().nonnegative().nullable(),
  potentiallyReclaimableBytes: z.number().nonnegative().nullable(),
  confirmedRecoveredBytes: z.number().nonnegative(),
  fileCount: z.number().int().nonnegative().optional(),
  directoryCount: z.number().int().nonnegative().optional(),
  skippedEntries: z.number().int().nonnegative().optional(),
  failedEntries: z.number().int().nonnegative().optional(),
  sharedFileCount: z.number().int().nonnegative(),
  deduplicatedIdentityCount: z.number().int().nonnegative(),
  physicalMeasurementStatus: MeasurementAvailabilitySchema,
  limitations: z.array(z.string()),
});

export interface ScanSummary {
  totalProjects: number;
  activeProjects: number;
  missingDependencyProjects: number;
  malformedProjects: number;
  conflictingLockfileProjects: number;
  durationMs: number;
  cancelled: boolean;
  hasRecoverableFailures: boolean;
}

export interface ScanResult {
  schemaVersion?: typeof ORBIT_REPORT_SCHEMA_VERSION | undefined;
  rootPath: string;
  rootPaths?: string[] | undefined;
  startedAt: string;
  completedAt: string;
  durationMs: number;
  cancelled: boolean;
  options: {
    maxDepth: number;
    concurrency: number;
    measureStorage: boolean;
    followSymlinks: boolean;
  };
  projects: Project[];
  storageReport: StorageReport;
  summary?: ScanSummary | undefined;
  errors: ScanError[];
}

export const ScanResultSchema: z.ZodType<ScanResult> = z.object({
  schemaVersion: z.literal(ORBIT_REPORT_SCHEMA_VERSION).optional(),
  rootPath: z.string(),
  rootPaths: z.array(z.string()).optional(),
  startedAt: z.string(),
  completedAt: z.string(),
  durationMs: z.number().nonnegative(),
  cancelled: z.boolean(),
  options: z.object({
    maxDepth: z.number().int().nonnegative(),
    concurrency: z.number().int().positive(),
    measureStorage: z.boolean(),
    followSymlinks: z.boolean(),
  }),
  projects: z.array(ProjectSchema),
  storageReport: StorageReportSchema,
  errors: z.array(ScanErrorSchema),
});

export interface CacheEntry {
  id: string;
  projectId: string;
  projectName: string;
  directoryName: string;
  path: string;
  category: StorageArtifactCategory;
  detailedCategory?: CacheCategory | undefined;
  logicalBytes: number | null;
  regenerable: boolean;
  safeToAnalyze: boolean;
  notes: string;
}

export const CacheEntrySchema: z.ZodType<CacheEntry> = z.object({
  id: z.string(),
  projectId: z.string(),
  projectName: z.string(),
  directoryName: z.string(),
  path: z.string(),
  category: StorageArtifactCategorySchema,
  detailedCategory: CacheCategorySchema.optional(),
  logicalBytes: z.number().nonnegative().nullable(),
  regenerable: z.boolean(),
  safeToAnalyze: z.boolean(),
  notes: z.string(),
});

export interface CleanupCandidate {
  id: string;
  projectId: string;
  projectName: string;
  targetPath: string;
  directoryName: string;
  category: StorageArtifactCategory;
  logicalBytes: number | null;
  estimatedReclaimableBytes: number | null;
  requiresLockfileVerification: boolean;
  hasValidLockfile: boolean;
  blockedReason: string | null;
}

export const CleanupCandidateSchema: z.ZodType<CleanupCandidate> = z.object({
  id: z.string(),
  projectId: z.string(),
  projectName: z.string(),
  targetPath: z.string(),
  directoryName: z.string(),
  category: StorageArtifactCategorySchema,
  logicalBytes: z.number().nonnegative().nullable(),
  estimatedReclaimableBytes: z.number().nonnegative().nullable(),
  requiresLockfileVerification: z.boolean(),
  hasValidLockfile: z.boolean(),
  blockedReason: z.string().nullable(),
});

export interface CleanupPlan {
  createdAt: string;
  rootPath: string;
  dryRunOnly: true;
  executionEnabled: false;
  candidates: CleanupCandidate[];
  totalLogicalCandidateBytes: number;
  totalEstimatedReclaimableBytes: number | null;
  warnings: string[];
}

export const CleanupPlanSchema: z.ZodType<CleanupPlan> = z.object({
  createdAt: z.string(),
  rootPath: z.string(),
  dryRunOnly: z.literal(true),
  executionEnabled: z.literal(false),
  candidates: z.array(CleanupCandidateSchema),
  totalLogicalCandidateBytes: z.number().nonnegative(),
  totalEstimatedReclaimableBytes: z.number().nonnegative().nullable(),
  warnings: z.array(z.string()),
});

export interface RestorePlan {
  createdAt: string;
  projectId: ProjectId;
  projectPath: string;
  packageManager: PackageManager;
  lockfilePath: string | null;
  suggestedCommands: string[];
  executionEnabled: false;
}

export interface Runtime {
  name: "node" | "npm" | "pnpm" | "yarn" | "bun" | "git" | "rustc" | "cargo";
  available: boolean;
  version: string | null;
  executablePath: string | null;
  error: string | null;
}
export type RuntimeInfo = Runtime;

export const RuntimeSchema: z.ZodType<Runtime> = z.object({
  name: z.enum(["node", "npm", "pnpm", "yarn", "bun", "git", "rustc", "cargo"]),
  available: z.boolean(),
  version: z.string().nullable(),
  executablePath: z.string().nullable(),
  error: z.string().nullable(),
});

export interface PlatformInfo {
  schemaVersion?: typeof ORBIT_REPORT_SCHEMA_VERSION | undefined;
  os: string;
  platform: string;
  arch: string;
  release: string;
  nodeVersion: string;
  hardLinksSupported: boolean | null;
  symlinksSupported: boolean | null;
  inodeIdentityReliable: boolean | null;
  physicalBlockAllocationAvailable: boolean;
  capabilitiesNote: string;
  runtimes: Runtime[];
}

export const PlatformInfoSchema: z.ZodType<PlatformInfo> = z.object({
  schemaVersion: z.literal(ORBIT_REPORT_SCHEMA_VERSION).optional(),
  os: z.string(),
  platform: z.string(),
  arch: z.string(),
  release: z.string(),
  nodeVersion: z.string(),
  hardLinksSupported: z.boolean().nullable(),
  symlinksSupported: z.boolean().nullable(),
  inodeIdentityReliable: z.boolean().nullable(),
  physicalBlockAllocationAvailable: z.boolean(),
  capabilitiesNote: z.string(),
  runtimes: z.array(RuntimeSchema),
});

export interface Workspace {
  id: string;
  name: string;
  rootPath: string;
  mode: "local" | "cloud";
  status: "ready" | "scanning" | "hibernated" | "unavailable";
  projectCount: number;
  lastScannedAt: string | null;
}

export const WorkspaceSchema: z.ZodType<Workspace> = z.object({
  id: z.string(),
  name: z.string(),
  rootPath: z.string(),
  mode: z.enum(["local", "cloud"]),
  status: z.enum(["ready", "scanning", "hibernated", "unavailable"]),
  projectCount: z.number().int().nonnegative(),
  lastScannedAt: z.string().nullable(),
});

export interface OrbitConfig {
  maxDepth: number;
  concurrency: number;
  measureStorage: boolean;
  followSymlinks: boolean;
  excludeDirs: string[];
  logLevel: "silent" | "error" | "warn" | "info" | "debug";
  outputFormat: "table" | "json";
  theme: "dark" | "light" | "system";
  cloud: {
    enabled: boolean;
    apiBaseUrl?: string | undefined;
  };
}

export const OrbitConfigSchema = z.object({
  maxDepth: z.number().int().min(0).max(64).default(8),
  concurrency: z.number().int().min(1).max(64).default(8),
  measureStorage: z.boolean().default(true),
  followSymlinks: z.boolean().default(false),
  excludeDirs: z
    .array(z.string())
    .default([
      "node_modules",
      ".git",
      ".next",
      ".turbo",
      "dist",
      "build",
      "coverage",
      ".cache",
      ".parcel-cache",
      ".pnpm-store",
      "target",
      ".venv",
      "vendor",
    ]),
  logLevel: z.enum(["silent", "error", "warn", "info", "debug"]).default("warn"),
  outputFormat: z.enum(["table", "json"]).default("table"),
  theme: z.enum(["dark", "light", "system"]).default("dark"),
  cloud: z
    .object({
      enabled: z.boolean().default(false),
      apiBaseUrl: z.string().url().optional(),
    })
    .default({ enabled: false }),
});

/**
 * Safely converts a BigInt byte count into a JSON-safe number when within MAX_SAFE_INTEGER.
 * Caps/clamps explicitly rather than overflowing silently; returns null if negative.
 */
export function safeBigIntToByteNumber(value: bigint): number | null {
  if (value < 0n) {
    return null;
  }
  if (value <= BigInt(Number.MAX_SAFE_INTEGER)) {
    return Number(value);
  }
  return Number.MAX_SAFE_INTEGER;
}

/**
 * Serializes Orbit data safely to JSON, formatting any unexpected BigInt fields cleanly.
 */
export function serializeOrbitJson(value: unknown, pretty = false): string {
  return JSON.stringify(
    value,
    (_key, current) => {
      if (typeof current === "bigint") {
        if (current >= 0n && current <= BigInt(Number.MAX_SAFE_INTEGER)) {
          return Number(current);
        }
        return current.toString();
      }
      return current;
    },
    pretty ? 2 : undefined,
  );
}
