import { z } from "zod";
import type { PackageManagerSchema } from "./models.js";

export const ORBIT_PHASE4_SCHEMA_VERSION = "4.0.0" as const;

export const DEPENDENCY_BACKENDS = [
  "npm",
  "pnpm",
  "yarn-classic",
  "yarn-modern",
  "bun",
  "unknown",
] as const;
export type DependencyBackend = (typeof DEPENDENCY_BACKENDS)[number];
export const DependencyBackendSchema = z.enum(DEPENDENCY_BACKENDS);

export const INSTALLATION_STRATEGIES = [
  "PRESERVE_EXISTING_MANAGER",
  "PNPM_SHARED_STORE",
  "PNPM_OFFLINE",
  "PNPM_FROZEN_INSTALL",
  "STAGED_MIGRATION",
  "QUARANTINE_RESTORE",
  "UNSUPPORTED",
] as const;
export type InstallationStrategy = (typeof INSTALLATION_STRATEGIES)[number];
export const InstallationStrategySchema = z.enum(INSTALLATION_STRATEGIES);

export const SHARING_STATES = [
  "SHARED_FILE_IDENTITY_CONFIRMED",
  "COPY_ON_WRITE_REPORTED",
  "DISTINCT_FILE_IDENTITIES",
  "CONTENT_MATCH_ONLY",
  "COPY_FALLBACK",
  "SHARING_UNKNOWN",
  "UNSUPPORTED",
] as const;
export type SharingState = (typeof SHARING_STATES)[number];
export const SharingStateSchema = z.enum(SHARING_STATES);

export const PACKAGE_IMPORT_METHODS = [
  "auto",
  "hardlink",
  "clone",
  "clone-or-copy",
  "copy",
  "unknown",
] as const;
export type PackageImportMethod = (typeof PACKAGE_IMPORT_METHODS)[number];

export const MIGRATION_COMPATIBILITY_LEVELS = [
  "SUPPORTED",
  "SUPPORTED_WITH_WARNINGS",
  "MANUAL_REVIEW_REQUIRED",
  "PARTIALLY_SUPPORTED",
  "UNSUPPORTED",
  "BLOCKED",
] as const;
export type MigrationCompatibility = (typeof MIGRATION_COMPATIBILITY_LEVELS)[number];
export const MigrationCompatibilitySchema = z.enum(MIGRATION_COMPATIBILITY_LEVELS);

export const MIGRATION_DIFF_CATEGORIES = [
  "UNCHANGED",
  "STRUCTURAL_DIFFERENCE",
  "RESOLUTION_CHANGED",
  "SOURCE_CHANGED",
  "PEER_CONTEXT_CHANGED",
  "OPTIONAL_VARIANT_CHANGED",
  "MISSING_DEPENDENCY",
  "UNSUPPORTED_COMPARISON",
  "INTEGRITY_CONFLICT",
] as const;
export type DependencyDiffCategory = (typeof MIGRATION_DIFF_CATEGORIES)[number];

export const ROLLBACK_LEVELS = [
  "EXACT_DEPENDENCY_RECOVERY_AVAILABLE",
  "CONFIGURATION_RECOVERY_AVAILABLE",
  "LOCKED_REINSTALL_REQUIRED",
  "EXTERNAL_DEPENDENCIES_REQUIRED",
  "MANUAL_RECOVERY_REQUIRED",
  "ROLLBACK_BLOCKED",
] as const;
export type RollbackLevel = (typeof ROLLBACK_LEVELS)[number];
export const RollbackLevelSchema = z.enum(ROLLBACK_LEVELS);

export const OFFLINE_READINESS_STATES = [
  "UNKNOWN",
  "CACHE_PRESENT",
  "PARTIALLY_AVAILABLE",
  "LIKELY_AVAILABLE",
  "OFFLINE_INSTALL_VERIFIED",
  "MISSING_DEPENDENCIES",
  "OFFLINE_UNSUPPORTED",
] as const;
export type OfflineReadinessState = (typeof OFFLINE_READINESS_STATES)[number];
export const OfflineReadinessStateSchema = z.enum(OFFLINE_READINESS_STATES);

export interface DependencyBackendCapabilities {
  backend: DependencyBackend;
  supportsSharedStore: boolean;
  supportsFrozenInstall: boolean;
  supportsOfflineInstall: boolean;
  supportsScriptDisable: boolean;
  supportsIgnoreHooks: boolean;
  supportsLockfileImport: boolean;
  supportsStoreDiagnostics: boolean;
  supportsAddRemoveUpdate: boolean;
  supportsOutdatedAndWhy: boolean;
  supportsReadOnlyStore: boolean;
  notes: string[];
}

export interface BackendVersionInfo {
  backend: DependencyBackend;
  available: boolean;
  version: string | null;
  major: number | null;
  executablePath: string | null;
  invocationKind: "native-binary" | "node-script" | "missing";
  scriptPath: string | null;
  error: string | null;
}

export interface PackageManagerCapabilities {
  backend: DependencyBackend;
  capabilities: DependencyBackendCapabilities;
  versionInfo: BackendVersionInfo;
}

export interface StoreVolume {
  volumeId: string | null;
  mountRoot: string;
  filesystemType: string | null;
  freeBytes: string | null;
  supportsHardLinks: boolean | null;
  supportsSymlinks: boolean | null;
  supportsJunctions: boolean | null;
  supportsCopyOnWrite: "detected" | "unsupported" | "unknown";
  supportsAllocationMeasurement: boolean;
  supportsLongPaths: boolean | null;
  recommendedImportMethod: PackageImportMethod;
  limitations: string[];
}

export interface StoreHealth {
  status: "healthy" | "warnings" | "degraded" | "missing" | "unavailable";
  readable: boolean;
  writable: boolean;
  storeStatusExitCode: number | null;
  diagnostics: string[];
}

export interface StoreUsage {
  logicalBytes: string;
  uniqueIdentityBytes: string;
  allocatedBytes: string | null;
  fileCount: number;
  uniqueIdentityCount: number;
  hardLinkedIdentityCount: number;
  limitations: string[];
}

export interface PackageStoreIdentity {
  storeId: string;
  backend: DependencyBackend;
  storePath: string;
  canonicalPath: string;
  volumeId: string | null;
}

export interface PackageStore {
  identity: PackageStoreIdentity;
  exists: boolean;
  packageManagerVersion: string | null;
  volume: StoreVolume;
  health: StoreHealth;
  usage: StoreUsage | null;
  associatedProjectIds: string[];
  crossVolumeProjectPaths: string[];
  discoveredAt: string;
}

export interface ProjectStoreAssociation {
  projectId: string;
  projectPath: string;
  projectVolumeId: string | null;
  storeId: string;
  storePath: string;
  storeVolumeId: string | null;
  sameVolume: boolean;
  recommendedMethod: PackageImportMethod;
  warnings: string[];
}

export interface InstallationDiagnostic {
  severity: "info" | "warning" | "error";
  code: string;
  message: string;
}

export interface InstallationPlan {
  schemaVersion: typeof ORBIT_PHASE4_SCHEMA_VERSION;
  planId: string;
  projectId: string;
  projectName: string;
  projectPath: string;
  backend: DependencyBackend;
  strategy: InstallationStrategy;
  executable: string | null;
  args: string[];
  storePath: string | null;
  sameVolumeStore: boolean | null;
  hasLockfile: boolean;
  frozen: boolean;
  offline: boolean;
  scriptsDisabled: boolean;
  hooksDisabled: boolean;
  requiresNetwork: boolean;
  dryRun: boolean;
  diagnostics: InstallationDiagnostic[];
  createdAt: string;
}

export interface InstallationResult {
  planId: string;
  operationId: string;
  projectId: string;
  backend: DependencyBackend;
  strategy: InstallationStrategy;
  executed: boolean;
  success: boolean;
  exitCode: number | null;
  durationMs: number;
  commandPreview: string;
  scriptsDisabled: boolean;
  hooksDisabled: boolean;
  offline: boolean;
  stdoutRedacted: string;
  stderrRedacted: string;
  diagnostics: InstallationDiagnostic[];
  sharingReport: DependencySharingReport | null;
  completedAt: string;
}

export interface PackageIntegrity {
  algorithm: string | null;
  digest: string | null;
}

export interface PackageReference {
  name: string;
  versionSpec: string;
  depType: "dependencies" | "devDependencies" | "peerDependencies" | "optionalDependencies";
  isWorkspace: boolean;
  isLocalFile: boolean;
  isGit: boolean;
  isAlias: boolean;
}

export interface DependencyGraphNode {
  nodeId: string;
  name: string;
  version: string;
  resolutionSource: string;
  integrity: PackageIntegrity;
  peerContext: string | null;
  isDirect: boolean;
  isWorkspace: boolean;
  isOptional: boolean;
  isDev: boolean;
  platformConstraints: string[];
  aliasTarget: string | null;
  referencingProjectIds: string[];
  installPath: string | null;
  sharingState: SharingState;
}

export interface DependencyGraphEdge {
  fromNodeId: string;
  toNodeId: string;
  specifier: string;
  depType: "prod" | "dev" | "peer" | "optional" | "workspace";
}

export interface NormalizedDependencyGraph {
  schemaVersion: typeof ORBIT_PHASE4_SCHEMA_VERSION;
  graphId: string;
  projectId: string;
  projectName: string;
  projectPath: string;
  backend: DependencyBackend;
  lockfilePath: string | null;
  lockfileFormat: string | null;
  completeness: "complete" | "partial" | "unavailable";
  nodes: DependencyGraphNode[];
  edges: DependencyGraphEdge[];
  cyclesDetected: number;
  warnings: string[];
  generatedAt: string;
}

export interface DependencyGraphDifference {
  category: DependencyDiffCategory;
  packageName: string;
  fromVersion: string | null;
  toVersion: string | null;
  fromSource: string | null;
  toSource: string | null;
  fromIntegrity: string | null;
  toIntegrity: string | null;
  severity: "info" | "warning" | "critical";
  explanation: string;
}

export interface MigrationRisk {
  code: string;
  severity: "info" | "warning" | "high" | "blocker";
  category: string;
  message: string;
  evidence: string;
  recommendation: string;
}

export interface MigrationCandidate {
  projectId: string;
  projectName: string;
  projectPath: string;
  sourceBackend: DependencyBackend;
  targetBackend: "pnpm";
  compatibility: MigrationCompatibility;
  risks: MigrationRisk[];
  affectedWorkspaceMembers: string[];
  lockfilePaths: string[];
  hasExistingPnpmLock: boolean;
  hasNativeIndicators: boolean;
  hasPostinstallScripts: boolean;
  hasPrivateRegistryConfig: boolean;
  hasLocalFileDeps: boolean;
  hasGitDeps: boolean;
  hasCiReferences: boolean;
}

export interface MigrationSnapshot {
  snapshotId: string;
  projectPath: string;
  capturedAt: string;
  manifestFingerprint: string;
  lockfileFingerprints: Record<string, string>;
  configFingerprints: Record<string, string>;
  nodeModulesIdentity: string | null;
  nodeModulesLogicalBytes: string | null;
}

export interface MigrationPlan {
  schemaVersion: typeof ORBIT_PHASE4_SCHEMA_VERSION;
  migrationPlanId: string;
  planDigest: string;
  status:
    | "PLANNED"
    | "STAGED"
    | "AUTHORIZED"
    | "EXECUTING"
    | "COMPLETED"
    | "ROLLED_BACK"
    | "FAILED"
    | "INVALIDATED"
    | "EXPIRED"
    | "CANCELLED";
  projectId: string;
  projectName: string;
  projectPath: string;
  projectIdentity: string | null;
  sourceBackend: DependencyBackend;
  sourceVersion: string | null;
  targetBackend: "pnpm";
  targetVersion: string | null;
  workspaceRootPath: string | null;
  workspaceMemberPaths: string[];
  compatibility: MigrationCompatibility;
  risks: MigrationRisk[];
  targetStorePath: string | null;
  targetStoreSameVolume: boolean | null;
  recommendedImportMethod: PackageImportMethod;
  manifestFingerprint: string;
  lockfileFingerprint: string;
  policyFingerprint: string;
  proposedChanges: string[];
  proposedCommands: string[];
  requiresNetwork: boolean;
  requiresScriptReview: boolean;
  stagingPath: string | null;
  stagedDifferences: DependencyGraphDifference[];
  estimatedStagingBytes: string;
  rollbackStrategy: string;
  createdAt: string;
  expiresAt: string;
}

export interface MigrationResult {
  migrationId: string;
  migrationPlanId: string;
  projectId: string;
  status: "COMPLETED" | "PARTIAL" | "FAILED" | "CANCELLED";
  rollbackLevel: RollbackLevel;
  backupDir: string | null;
  quarantineId: string | null;
  differences: DependencyGraphDifference[];
  beforeSharing: DependencySharingReport | null;
  afterSharing: DependencySharingReport | null;
  warnings: string[];
  failureMessage: string | null;
  startedAt: string;
  completedAt: string;
}

export interface MigrationRollback {
  rollbackId: string;
  migrationId: string;
  projectId: string;
  status: "ROLLED_BACK" | "BLOCKED" | "PARTIAL" | "FAILED";
  rollbackLevel: RollbackLevel;
  restoredFiles: string[];
  conflictingFiles: string[];
  quarantineRestored: boolean;
  warnings: string[];
  executedAt: string;
}

export interface DependencySharingReport {
  schemaVersion: typeof ORBIT_PHASE4_SCHEMA_VERSION;
  projectId: string | null;
  scopePath: string;
  backend: DependencyBackend;
  storePath: string | null;
  sameVolumeStore: boolean | null;
  totalLogicalBytes: string;
  uniqueIdentityBytes: string;
  allocatedBytes: string | null;
  sharedIdentityLogicalBytes: string;
  distinctCopyLogicalBytes: string;
  duplicateContentLogicalBytes: string | null;
  totalFileCount: number;
  sharedFileCount: number;
  distinctFileCount: number;
  externalLinkCount: number;
  sharingState: SharingState;
  observedMultiProjectSharing: boolean;
  limitations: string[];
  measuredAt: string;
}

export interface OfflineReadiness {
  projectId: string;
  projectPath: string;
  backend: DependencyBackend;
  state: OfflineReadinessState;
  storePath: string | null;
  storeExists: boolean;
  hasLockfile: boolean;
  hasLifecycleScripts: boolean;
  lastVerifiedAt: string | null;
  missingEvidence: string[];
  warnings: string[];
}

export interface InstallationBenchmark {
  scenario: string;
  backend: DependencyBackend;
  storeMode: "cold" | "warm" | "offline";
  scriptsDisabled: boolean;
  repetitions: number;
  medianMs: number;
  minMs: number;
  maxMs: number;
  projectLogicalBytes: string;
  storeLogicalBytes: string;
  uniqueIdentityBytes: string;
  sharedFileCount: number;
  orchestrationOverheadMs: number | null;
  notes: string[];
}

export interface DependencyOptimizationRecommendation {
  id: string;
  projectId: string;
  projectName: string;
  category:
    | "migrate-npm-to-pnpm"
    | "cross-volume-store"
    | "multi-version-spread"
    | "offline-readiness"
    | "hibernate-inactive"
    | "verify-store";
  priority: "high" | "medium" | "low";
  title: string;
  description: string;
  suggestedCommand: string;
  evidence: string[];
  limitations: string[];
}

export interface Phase4AuditBundle {
  schemaVersion: typeof ORBIT_PHASE4_SCHEMA_VERSION;
  generatedAt: string;
  redactedPaths: boolean;
  stores: PackageStore[];
  sharingReports: DependencySharingReport[];
  migrations: MigrationResult[];
  rollbacks: MigrationRollback[];
  offlineReadiness: OfflineReadiness[];
  recommendations: DependencyOptimizationRecommendation[];
}

export const DependencySharingReportSchema: z.ZodType<DependencySharingReport> = z.object({
  schemaVersion: z.literal(ORBIT_PHASE4_SCHEMA_VERSION),
  projectId: z.string().nullable(),
  scopePath: z.string(),
  backend: DependencyBackendSchema,
  storePath: z.string().nullable(),
  sameVolumeStore: z.boolean().nullable(),
  totalLogicalBytes: z.string(),
  uniqueIdentityBytes: z.string(),
  allocatedBytes: z.string().nullable(),
  sharedIdentityLogicalBytes: z.string(),
  distinctCopyLogicalBytes: z.string(),
  duplicateContentLogicalBytes: z.string().nullable(),
  totalFileCount: z.number().int().nonnegative(),
  sharedFileCount: z.number().int().nonnegative(),
  distinctFileCount: z.number().int().nonnegative(),
  externalLinkCount: z.number().int().nonnegative(),
  sharingState: SharingStateSchema,
  observedMultiProjectSharing: z.boolean(),
  limitations: z.array(z.string()),
  measuredAt: z.string(),
});

export const DependencyGraphDifferenceSchema: z.ZodType<DependencyGraphDifference> = z.object({
  category: z.enum(MIGRATION_DIFF_CATEGORIES),
  packageName: z.string(),
  fromVersion: z.string().nullable(),
  toVersion: z.string().nullable(),
  fromSource: z.string().nullable(),
  toSource: z.string().nullable(),
  fromIntegrity: z.string().nullable(),
  toIntegrity: z.string().nullable(),
  severity: z.enum(["info", "warning", "critical"]),
  explanation: z.string(),
});

export const MigrationResultSchema: z.ZodType<MigrationResult> = z.object({
  migrationId: z.string(),
  migrationPlanId: z.string(),
  projectId: z.string(),
  status: z.enum(["COMPLETED", "PARTIAL", "FAILED", "CANCELLED"]),
  rollbackLevel: RollbackLevelSchema,
  backupDir: z.string().nullable(),
  quarantineId: z.string().nullable(),
  differences: z.array(DependencyGraphDifferenceSchema),
  beforeSharing: DependencySharingReportSchema.nullable(),
  afterSharing: DependencySharingReportSchema.nullable(),
  warnings: z.array(z.string()),
  failureMessage: z.string().nullable(),
  startedAt: z.string(),
  completedAt: z.string(),
});

export const MigrationRollbackSchema: z.ZodType<MigrationRollback> = z.object({
  rollbackId: z.string(),
  migrationId: z.string(),
  projectId: z.string(),
  status: z.enum(["ROLLED_BACK", "BLOCKED", "PARTIAL", "FAILED"]),
  rollbackLevel: RollbackLevelSchema,
  restoredFiles: z.array(z.string()),
  conflictingFiles: z.array(z.string()),
  quarantineRestored: z.boolean(),
  warnings: z.array(z.string()),
  executedAt: z.string(),
});

export const OfflineReadinessSchema: z.ZodType<OfflineReadiness> = z.object({
  projectId: z.string(),
  projectPath: z.string(),
  backend: DependencyBackendSchema,
  state: OfflineReadinessStateSchema,
  storePath: z.string().nullable(),
  storeExists: z.boolean(),
  hasLockfile: z.boolean(),
  hasLifecycleScripts: z.boolean(),
  lastVerifiedAt: z.string().nullable(),
  missingEvidence: z.array(z.string()),
  warnings: z.array(z.string()),
});

export const DependencyOptimizationRecommendationSchema: z.ZodType<DependencyOptimizationRecommendation> =
  z.object({
    id: z.string(),
    projectId: z.string(),
    projectName: z.string(),
    category: z.enum([
      "migrate-npm-to-pnpm",
      "cross-volume-store",
      "multi-version-spread",
      "offline-readiness",
      "hibernate-inactive",
      "verify-store",
    ]),
    priority: z.enum(["high", "medium", "low"]),
    title: z.string(),
    description: z.string(),
    suggestedCommand: z.string(),
    evidence: z.array(z.string()),
    limitations: z.array(z.string()),
  });

export const StoreVolumeSchema: z.ZodType<StoreVolume> = z.object({
  volumeId: z.string().nullable(),
  mountRoot: z.string(),
  filesystemType: z.string().nullable(),
  freeBytes: z.string().nullable(),
  supportsHardLinks: z.boolean().nullable(),
  supportsSymlinks: z.boolean().nullable(),
  supportsJunctions: z.boolean().nullable(),
  supportsCopyOnWrite: z.enum(["detected", "unsupported", "unknown"]),
  supportsAllocationMeasurement: z.boolean(),
  supportsLongPaths: z.boolean().nullable(),
  recommendedImportMethod: z.enum(PACKAGE_IMPORT_METHODS),
  limitations: z.array(z.string()),
});

export const PackageStoreSchema: z.ZodType<PackageStore> = z.object({
  identity: z.object({
    storeId: z.string(),
    backend: DependencyBackendSchema,
    storePath: z.string(),
    canonicalPath: z.string(),
    volumeId: z.string().nullable(),
  }),
  exists: z.boolean(),
  packageManagerVersion: z.string().nullable(),
  volume: StoreVolumeSchema,
  health: z.object({
    status: z.enum(["healthy", "warnings", "degraded", "missing", "unavailable"]),
    readable: z.boolean(),
    writable: z.boolean(),
    storeStatusExitCode: z.number().nullable(),
    diagnostics: z.array(z.string()),
  }),
  usage: z
    .object({
      logicalBytes: z.string(),
      uniqueIdentityBytes: z.string(),
      allocatedBytes: z.string().nullable(),
      fileCount: z.number().int().nonnegative(),
      uniqueIdentityCount: z.number().int().nonnegative(),
      hardLinkedIdentityCount: z.number().int().nonnegative(),
      limitations: z.array(z.string()),
    })
    .nullable(),
  associatedProjectIds: z.array(z.string()),
  crossVolumeProjectPaths: z.array(z.string()),
  discoveredAt: z.string(),
});

export const Phase4AuditBundleSchema: z.ZodType<Phase4AuditBundle> = z.object({
  schemaVersion: z.literal(ORBIT_PHASE4_SCHEMA_VERSION),
  generatedAt: z.string(),
  redactedPaths: z.boolean(),
  stores: z.array(PackageStoreSchema),
  sharingReports: z.array(DependencySharingReportSchema),
  migrations: z.array(MigrationResultSchema),
  rollbacks: z.array(MigrationRollbackSchema),
  offlineReadiness: z.array(OfflineReadinessSchema),
  recommendations: z.array(DependencyOptimizationRecommendationSchema),
});

export const PACKAGE_MANAGER_TO_BACKEND: Record<
  z.infer<typeof PackageManagerSchema>,
  DependencyBackend
> = {
  npm: "npm",
  pnpm: "pnpm",
  yarn: "yarn-classic",
  bun: "bun",
  unknown: "unknown",
};
