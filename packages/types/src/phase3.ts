import { z } from "zod";
import { PackageManagerSchema, type PackageManager } from "./models.js";

export const ORBIT_PHASE3_SCHEMA_VERSION = "3.0.0" as const;

export const PHASE3_EXIT_CODES = {
  SUCCESS: 0,
  FAILURE: 1,
  INVALID_ARGS: 2,
  PARTIAL_FAILURE: 3,
  AUTHORIZATION_REQUIRED: 10,
  UNSAFE_CANDIDATE: 11,
  STALE_PLAN: 12,
  PROTECTED_PROJECT: 13,
  RESTORATION_BLOCKED: 14,
  OPERATION_CONFLICT: 15,
  RECOVERY_REQUIRED: 16,
  INTERRUPTED: 130,
} as const;

export type OrbitPhase3ExitCode = (typeof PHASE3_EXIT_CODES)[keyof typeof PHASE3_EXIT_CODES];

export const PROJECT_LIFECYCLE_STATES = [
  "DISCOVERED",
  "UNMANAGED",
  "ACTIVE",
  "ANALYZING",
  "READY_FOR_HIBERNATION",
  "HIBERNATION_PLANNED",
  "HIBERNATING",
  "HIBERNATED",
  "RESTORE_REQUIRED",
  "RESTORING",
  "VALIDATING",
  "ACTIVE_WITH_WARNINGS",
  "PARTIALLY_HIBERNATED",
  "PARTIALLY_RESTORED",
  "RECOVERY_REQUIRED",
  "FAILED",
  "UNKNOWN",
] as const;

export type ProjectLifecycleState = (typeof PROJECT_LIFECYCLE_STATES)[number];
export const ProjectLifecycleStateSchema = z.enum(PROJECT_LIFECYCLE_STATES);

export const PROTECTION_SCOPES = [
  "full-project",
  "dependencies",
  "build-artifacts",
  "directory",
  "exclude-recommendations",
] as const;
export type ProtectionScope = (typeof PROTECTION_SCOPES)[number];
export const ProtectionScopeSchema = z.enum(PROTECTION_SCOPES);

export interface ProjectProtectionRecord {
  protectionId: string;
  projectId: string | null;
  targetPath: string;
  canonicalPath: string;
  scope: ProtectionScope;
  relativeTarget: string | null;
  reason: string;
  createdAt: string;
  createdBy: string;
}

export const ProjectProtectionRecordSchema: z.ZodType<ProjectProtectionRecord> = z.object({
  protectionId: z.string(),
  projectId: z.string().nullable(),
  targetPath: z.string(),
  canonicalPath: z.string(),
  scope: ProtectionScopeSchema,
  relativeTarget: z.string().nullable(),
  reason: z.string(),
  createdAt: z.string(),
  createdBy: z.string(),
});

export interface ProjectLifecycleRecord {
  projectId: string;
  canonicalPath: string;
  state: ProjectLifecycleState;
  lastOperationId: string | null;
  lastTransitionReason: string;
  evidenceJson: string;
  updatedAt: string;
  lastRestoredAt: string | null;
  lastHibernatedAt: string | null;
}

export const CLEANUP_CLASSIFICATION_CATEGORIES = [
  "dependencies",
  "framework-cache",
  "build-output",
  "package-store",
  "protected-content",
  "unknown",
] as const;
export type CleanupClassificationCategory = (typeof CLEANUP_CLASSIFICATION_CATEGORIES)[number];

export const CLEANUP_RISK_LEVELS = [
  "PROTECTED",
  "UNSUPPORTED",
  "LOW_RISK",
  "REVIEW_REQUIRED",
  "HIGH_RISK",
  "BLOCKED",
] as const;
export type CleanupRiskLevel = (typeof CLEANUP_RISK_LEVELS)[number];

export const RECOVERY_STRATEGIES = [
  "same-volume-quarantine",
  "permanent-delete",
  "blocked-no-op",
] as const;
export type RecoveryStrategy = (typeof RECOVERY_STRATEGIES)[number];

export const HIBERNATION_MODES = [
  "DEPENDENCIES_ONLY",
  "CACHES_ONLY",
  "STANDARD",
  "CUSTOM",
] as const;
export type HibernationMode = (typeof HIBERNATION_MODES)[number];

export const RESTORATION_READINESS_STATES = [
  "READY_FROM_QUARANTINE",
  "QUARANTINE_AVAILABLE_WITH_WARNINGS",
  "LOCKFILE_REINSTALL_AVAILABLE",
  "OFFLINE_RESTORE_VERIFIED",
  "EXTERNAL_ACCESS_REQUIRED",
  "MANUAL_REVIEW_REQUIRED",
  "RESTORATION_UNCERTAIN",
  "UNSUPPORTED",
  "BLOCKED",
] as const;
export type RestorationReadinessState = (typeof RESTORATION_READINESS_STATES)[number];

export const RESTORATION_VERIFICATION_LEVELS = [
  "FILESYSTEM_RESTORED",
  "DEPENDENCIES_INSTALLED",
  "DEPENDENCY_VALIDATION_PASSED",
  "RUNTIME_VALIDATION_PENDING",
  "PROJECT_VERIFIED",
  "RESTORED_WITH_WARNINGS",
  "RESTORATION_FAILED",
] as const;
export type RestorationVerificationLevel = (typeof RESTORATION_VERIFICATION_LEVELS)[number];

export const OPERATION_JOURNAL_STATES = [
  "PLANNED",
  "AUTHORIZED",
  "PREPARING",
  "PREPARED",
  "EXECUTING",
  "MOVED",
  "VERIFYING",
  "COMMITTED",
  "PURGING",
  "PURGED",
  "ROLLING_BACK",
  "ROLLED_BACK",
  "FAILED",
  "INTERRUPTED",
  "RECOVERY_REQUIRED",
] as const;
export type OperationJournalStatus = (typeof OPERATION_JOURNAL_STATES)[number];

export const PLAN_STATUSES = [
  "PLANNED",
  "DRY_RUN",
  "AUTHORIZED",
  "EXECUTING",
  "COMPLETED",
  "PARTIALLY_COMPLETED",
  "CANCELLED",
  "EXPIRED",
  "INVALIDATED",
  "FAILED",
] as const;
export type PlanStatus = (typeof PLAN_STATUSES)[number];

export interface RestorationReadinessReport {
  projectId: string;
  projectPath: string;
  readiness: RestorationReadinessState;
  packageManager: PackageManager;
  hasPackageManifest: boolean;
  hasValidLockfile: boolean;
  lockfilePaths: string[];
  manifestFingerprint: string | null;
  lockfileFingerprint: string | null;
  hasWorkspaceRoot: boolean;
  hasWorkspaceLocalDeps: boolean;
  hasGitDeps: boolean;
  hasNativeModules: boolean;
  hasLifecycleScripts: boolean;
  hasPackageManagerConfig: boolean;
  quarantineEntryId: string | null;
  reasons: string[];
  limitations: string[];
}

export interface ClassifiedCleanupCandidate {
  candidateId: string;
  projectId: string;
  projectName: string;
  projectRootPath: string;
  projectRootIdentity: string | null;
  relativePath: string;
  targetPath: string;
  candidateIdentity: string | null;
  volumeId: string | null;
  category: CleanupClassificationCategory;
  risk: CleanupRiskLevel;
  eligible: boolean;
  recoveryStrategy: RecoveryStrategy;
  logicalBytes: string;
  allocatedBytes: string | null;
  estimatedReclaimableBytes: string | null;
  blockedReason: string | null;
  evidence: string[];
  warnings: string[];
}

export interface CleanupPlanV3 {
  schemaVersion: typeof ORBIT_PHASE3_SCHEMA_VERSION;
  planId: string;
  planDigest: string;
  createdAt: string;
  expiresAt: string;
  operationType: "cleanup" | "hibernate" | "bulk-cleanup" | "bulk-hibernate";
  hibernationMode: HibernationMode | null;
  recoveryStrategy: RecoveryStrategy;
  status: PlanStatus;
  projectIds: string[];
  affectedRootPaths: string[];
  policyFingerprint: string;
  candidates: ClassifiedCleanupCandidate[];
  excludedCandidates: ClassifiedCleanupCandidate[];
  totalEligibleLogicalBytes: string;
  estimatedReclaimableBytes: string | null;
  requiredConfirmations: string[];
  warnings: string[];
  limitations: string[];
  dryRunOnly: boolean;
}

export interface CleanupAuthorization {
  authorizationId: string;
  planId: string;
  planDigest: string;
  authorizedAt: string;
  authorizedBy: "interactive-confirm" | "explicit-non-interactive" | "policy-explicit";
  scopeProjectIds: string[];
  permanentDeletionAcknowledged: boolean;
  expiresAt: string;
}

export interface QuarantineEntryRecord {
  quarantineId: string;
  operationId: string;
  planId: string;
  projectId: string;
  projectName: string;
  originalRootPath: string;
  originalRelativePath: string;
  originalTargetPath: string;
  originalIdentity: string | null;
  originalVolumeId: string | null;
  quarantinePath: string;
  quarantineIdentity: string | null;
  quarantineVolumeId: string | null;
  logicalBytes: string;
  allocatedBytes: string | null;
  status: "QUARANTINED" | "RESTORING" | "RESTORED" | "PURGING" | "PURGED" | "FAILED" | "MISSING";
  createdAt: string;
  retentionDays: number;
  expiresAt: string;
  verifiedOwnership: boolean;
  restoredAt: string | null;
  purgedAt: string | null;
}

export interface HibernationManifestRecord {
  schemaVersion: typeof ORBIT_PHASE3_SCHEMA_VERSION;
  manifestId: string;
  operationId: string;
  projectId: string;
  projectName: string;
  originalProjectPath: string;
  projectIdentity: string | null;
  packageManager: PackageManager;
  packageManagerVersion: string | null;
  nodeVersion: string;
  nodeEngines: string | null;
  platform: string;
  arch: string;
  workspaceRootPath: string | null;
  workspaceMemberPaths: string[];
  manifestFingerprint: string | null;
  lockfileFingerprint: string | null;
  hasLocalFileDeps: boolean;
  hasPackageManagerConfigFiles: boolean;
  hasEnvFilePresence: boolean;
  hasNativeModules: boolean;
  selectedMode: HibernationMode;
  removedRelativePaths: string[];
  quarantineIds: string[];
  recommendedRestoreExecutable: string;
  recommendedRestoreArgs: string[];
  readiness: RestorationReadinessState;
  limitations: string[];
  createdAt: string;
}

export const HibernationManifestRecordSchema: z.ZodType<HibernationManifestRecord> = z.object({
  schemaVersion: z.literal(ORBIT_PHASE3_SCHEMA_VERSION),
  manifestId: z.string(),
  operationId: z.string(),
  projectId: z.string(),
  projectName: z.string(),
  originalProjectPath: z.string(),
  projectIdentity: z.string().nullable(),
  packageManager: PackageManagerSchema,
  packageManagerVersion: z.string().nullable(),
  nodeVersion: z.string(),
  nodeEngines: z.string().nullable(),
  platform: z.string(),
  arch: z.string(),
  workspaceRootPath: z.string().nullable(),
  workspaceMemberPaths: z.array(z.string()),
  manifestFingerprint: z.string().nullable(),
  lockfileFingerprint: z.string().nullable(),
  hasLocalFileDeps: z.boolean(),
  hasPackageManagerConfigFiles: z.boolean(),
  hasEnvFilePresence: z.boolean(),
  hasNativeModules: z.boolean(),
  selectedMode: z.enum(HIBERNATION_MODES),
  removedRelativePaths: z.array(z.string()),
  quarantineIds: z.array(z.string()),
  recommendedRestoreExecutable: z.string(),
  recommendedRestoreArgs: z.array(z.string()),
  readiness: z.enum(RESTORATION_READINESS_STATES),
  limitations: z.array(z.string()),
  createdAt: z.string(),
});

export interface OperationJournalRecord {
  operationId: string;
  planId: string | null;
  authorizationId: string | null;
  projectId: string | null;
  operationType:
    | "quarantine"
    | "permanent-purge"
    | "quarantine-restore"
    | "quarantine-purge"
    | "hibernate"
    | "restore-dependencies"
    | "wake-dev"
    | "bulk-cleanup";
  status: OperationJournalStatus;
  sourcePath: string;
  sourceIdentity: string | null;
  relativePath: string | null;
  destinationPath: string | null;
  recoveryStrategy: RecoveryStrategy;
  preconditionJson: string;
  verificationJson: string | null;
  recoveryAvailable: boolean;
  failureMessage: string | null;
  startedAt: string;
  completedAt: string | null;
}

export interface StorageRecoveryMeasurement {
  measurementId: string;
  operationId: string;
  projectId: string | null;
  recordedAt: string;
  projectLogicalBytesRemoved: string;
  quarantinedBytes: string;
  permanentlyPurgedLogicalBytes: string;
  estimatedReclaimableBytes: string | null;
  observedVolumeFreeSpaceBeforeBytes: string | null;
  observedVolumeFreeSpaceAfterBytes: string | null;
  observedVolumeFreeSpaceDeltaBytes: string | null;
  confirmedAttributableRecoveryBytes: string | null;
  limitations: string[];
}

export interface MaintenancePolicyConfig {
  policyId: string;
  name: string;
  defaultStrategy: "same-volume-quarantine" | "permanent-explicit-only";
  quarantineRetentionDays: number;
  inactivityMinDays: number;
  eligibleCacheDirectories: string[];
  protectedPaths: string[];
  requireLockfileForDependencyCleanup: boolean;
  requireTrustedScriptsPrompt: boolean;
  scheduleEnabled: boolean;
  scheduleInterval: "disabled" | "daily" | "weekly" | "monthly";
  notifyOnLargeCaches: boolean;
  updatedAt: string;
}

export const MaintenancePolicyConfigSchema: z.ZodType<MaintenancePolicyConfig> = z.object({
  policyId: z.string().min(1),
  name: z.string().min(1),
  defaultStrategy: z.enum(["same-volume-quarantine", "permanent-explicit-only"]),
  quarantineRetentionDays: z.number().int().min(1).max(365),
  inactivityMinDays: z.number().int().min(0).max(3650),
  eligibleCacheDirectories: z.array(z.string()),
  protectedPaths: z.array(z.string()),
  requireLockfileForDependencyCleanup: z.boolean(),
  requireTrustedScriptsPrompt: z.boolean(),
  scheduleEnabled: z.boolean().default(false),
  scheduleInterval: z.enum(["disabled", "daily", "weekly", "monthly"]).default("disabled"),
  notifyOnLargeCaches: z.boolean().default(true),
  updatedAt: z.string(),
});

export interface OperationLockRecord {
  lockKey: string;
  operationId: string;
  ownerPid: number;
  hostname: string;
  acquiredAt: string;
  scope: string;
}

export const OperationJournalRecordSchema: z.ZodType<OperationJournalRecord> = z.object({
  operationId: z.string(),
  planId: z.string().nullable(),
  authorizationId: z.string().nullable(),
  projectId: z.string().nullable(),
  operationType: z.enum([
    "quarantine",
    "permanent-purge",
    "quarantine-restore",
    "quarantine-purge",
    "hibernate",
    "restore-dependencies",
    "wake-dev",
    "bulk-cleanup",
  ]),
  status: z.enum(OPERATION_JOURNAL_STATES),
  sourcePath: z.string(),
  sourceIdentity: z.string().nullable(),
  relativePath: z.string().nullable(),
  destinationPath: z.string().nullable(),
  recoveryStrategy: z.enum(RECOVERY_STRATEGIES),
  preconditionJson: z.string(),
  verificationJson: z.string().nullable(),
  recoveryAvailable: z.boolean(),
  failureMessage: z.string().nullable(),
  startedAt: z.string(),
  completedAt: z.string().nullable(),
});

export const QuarantineEntryRecordSchema: z.ZodType<QuarantineEntryRecord> = z.object({
  quarantineId: z.string(),
  operationId: z.string(),
  planId: z.string(),
  projectId: z.string(),
  projectName: z.string(),
  originalRootPath: z.string(),
  originalRelativePath: z.string(),
  originalTargetPath: z.string(),
  originalIdentity: z.string().nullable(),
  originalVolumeId: z.string().nullable(),
  quarantinePath: z.string(),
  quarantineIdentity: z.string().nullable(),
  quarantineVolumeId: z.string().nullable(),
  logicalBytes: z.string(),
  allocatedBytes: z.string().nullable(),
  status: z.enum([
    "QUARANTINED",
    "RESTORING",
    "RESTORED",
    "PURGING",
    "PURGED",
    "FAILED",
    "MISSING",
  ]),
  createdAt: z.string(),
  retentionDays: z.number(),
  expiresAt: z.string(),
  verifiedOwnership: z.boolean(),
  restoredAt: z.string().nullable(),
  purgedAt: z.string().nullable(),
});

export const StorageRecoveryMeasurementSchema: z.ZodType<StorageRecoveryMeasurement> = z.object({
  measurementId: z.string(),
  operationId: z.string(),
  projectId: z.string().nullable(),
  recordedAt: z.string(),
  projectLogicalBytesRemoved: z.string(),
  quarantinedBytes: z.string(),
  permanentlyPurgedLogicalBytes: z.string(),
  estimatedReclaimableBytes: z.string().nullable(),
  observedVolumeFreeSpaceBeforeBytes: z.string().nullable(),
  observedVolumeFreeSpaceAfterBytes: z.string().nullable(),
  observedVolumeFreeSpaceDeltaBytes: z.string().nullable(),
  confirmedAttributableRecoveryBytes: z.string().nullable(),
  limitations: z.array(z.string()),
});

export const ClassifiedCleanupCandidateSchema: z.ZodType<ClassifiedCleanupCandidate> = z.object({
  candidateId: z.string(),
  projectId: z.string(),
  projectName: z.string(),
  projectRootPath: z.string(),
  projectRootIdentity: z.string().nullable(),
  relativePath: z.string(),
  targetPath: z.string(),
  candidateIdentity: z.string().nullable(),
  volumeId: z.string().nullable(),
  category: z.enum(CLEANUP_CLASSIFICATION_CATEGORIES),
  risk: z.enum(CLEANUP_RISK_LEVELS),
  eligible: z.boolean(),
  recoveryStrategy: z.enum(RECOVERY_STRATEGIES),
  logicalBytes: z.string(),
  allocatedBytes: z.string().nullable(),
  estimatedReclaimableBytes: z.string().nullable(),
  blockedReason: z.string().nullable(),
  evidence: z.array(z.string()),
  warnings: z.array(z.string()),
});

export const CleanupPlanV3Schema: z.ZodType<CleanupPlanV3> = z.object({
  schemaVersion: z.literal(ORBIT_PHASE3_SCHEMA_VERSION),
  planId: z.string(),
  planDigest: z.string(),
  createdAt: z.string(),
  expiresAt: z.string(),
  operationType: z.enum(["cleanup", "hibernate", "bulk-cleanup", "bulk-hibernate"]),
  hibernationMode: z.enum(HIBERNATION_MODES).nullable(),
  recoveryStrategy: z.enum(RECOVERY_STRATEGIES),
  status: z.enum(PLAN_STATUSES),
  projectIds: z.array(z.string()),
  affectedRootPaths: z.array(z.string()),
  policyFingerprint: z.string(),
  candidates: z.array(ClassifiedCleanupCandidateSchema),
  excludedCandidates: z.array(ClassifiedCleanupCandidateSchema),
  totalEligibleLogicalBytes: z.string(),
  estimatedReclaimableBytes: z.string().nullable(),
  requiredConfirmations: z.array(z.string()),
  warnings: z.array(z.string()),
  limitations: z.array(z.string()),
  dryRunOnly: z.boolean(),
});

export interface OperationAuditReport {
  schemaVersion: typeof ORBIT_PHASE3_SCHEMA_VERSION;
  generatedAt: string;
  redactedPaths: boolean;
  operations: OperationJournalRecord[];
  quarantineEntries: QuarantineEntryRecord[];
  recoveryMeasurements: StorageRecoveryMeasurement[];
  protections: ProjectProtectionRecord[];
}

export const OperationAuditReportSchema: z.ZodType<OperationAuditReport> = z.object({
  schemaVersion: z.literal(ORBIT_PHASE3_SCHEMA_VERSION),
  generatedAt: z.string(),
  redactedPaths: z.boolean(),
  operations: z.array(OperationJournalRecordSchema),
  quarantineEntries: z.array(QuarantineEntryRecordSchema),
  recoveryMeasurements: z.array(StorageRecoveryMeasurementSchema),
  protections: z.array(ProjectProtectionRecordSchema),
});
