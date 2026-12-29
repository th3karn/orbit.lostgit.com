import { z } from "zod";
import {
  ORBIT_REPORT_SCHEMA_VERSION,
  PackageManagerSchema,
  ProjectSchema,
  ScanErrorSchema,
  StorageReportSchema,
  type PackageManager,
  type Project,
  type ScanError,
  type StorageReport,
} from "./models.js";

export const ORBIT_PHASE2_REPORT_SCHEMA_VERSION = "2.0.0" as const;

export const MEASUREMENT_QUALITIES = [
  "exact",
  "filesystem-reported",
  "estimated",
  "partial",
  "unsupported",
  "unavailable",
] as const;
export type MeasurementQuality = (typeof MEASUREMENT_QUALITIES)[number];
export const MeasurementQualitySchema = z.enum(MEASUREMENT_QUALITIES);

export interface PrecisionStorageMeasurement {
  /** Lossless base-10 integer string representation of bigint bytes, or null when unavailable. */
  bytes: string | null;
  quality: MeasurementQuality;
  method: string;
  limitations: string[];
}

export const PrecisionStorageMeasurementSchema: z.ZodType<PrecisionStorageMeasurement> = z.object({
  bytes: z.string().regex(/^\d+$/).nullable(),
  quality: MeasurementQualitySchema,
  method: z.string(),
  limitations: z.array(z.string()),
});

export interface SevenMeasurementsReport {
  logicalStorage: PrecisionStorageMeasurement;
  uniqueIdentityStorage: PrecisionStorageMeasurement;
  allocatedStorage: PrecisionStorageMeasurement;
  sharedIdentityStorage: PrecisionStorageMeasurement;
  duplicateContentStorage: PrecisionStorageMeasurement;
  estimatedOptimizationOpportunity: PrecisionStorageMeasurement;
  confirmedRecoveredStorage: PrecisionStorageMeasurement;
}

export const SevenMeasurementsReportSchema: z.ZodType<SevenMeasurementsReport> = z.object({
  logicalStorage: PrecisionStorageMeasurementSchema,
  uniqueIdentityStorage: PrecisionStorageMeasurementSchema,
  allocatedStorage: PrecisionStorageMeasurementSchema,
  sharedIdentityStorage: PrecisionStorageMeasurementSchema,
  duplicateContentStorage: PrecisionStorageMeasurementSchema,
  estimatedOptimizationOpportunity: PrecisionStorageMeasurementSchema,
  confirmedRecoveredStorage: PrecisionStorageMeasurementSchema,
});

export type PerformanceProfile = "low-resource" | "balanced" | "high-throughput";

export interface FilesystemVolumeInfo {
  volumeId: string;
  filesystemType: string | null;
  supportsInodeIdentity: boolean;
  supportsHardLinks: boolean;
  supportsPhysicalAllocation: boolean;
  isNetworkFilesystem: boolean;
  notes: string[];
}

export interface TrackedFileIdentity {
  volumeId: string;
  fileId: string;
  identityKey: string;
  firstObservedPath: string;
  sampleObservedPaths: string[];
  logicalBytes: string;
  allocatedBytes: string | null;
  reportedNlink: number;
  observedLinkCount: number;
  externalReferencesPossible: boolean;
  referencingProjectIds: string[];
  referencingCategories: string[];
}

export const TrackedFileIdentitySchema: z.ZodType<TrackedFileIdentity> = z.object({
  volumeId: z.string(),
  fileId: z.string(),
  identityKey: z.string(),
  firstObservedPath: z.string(),
  sampleObservedPaths: z.array(z.string()),
  logicalBytes: z.string(),
  allocatedBytes: z.string().nullable(),
  reportedNlink: z.number().int().nonnegative(),
  observedLinkCount: z.number().int().nonnegative(),
  externalReferencesPossible: z.boolean(),
  referencingProjectIds: z.array(z.string()),
  referencingCategories: z.array(z.string()),
});

export interface FileIdentitySummary {
  uniqueIdentityCount: number;
  hardLinkedIdentityCount: number;
  observedHardLinkEntries: number;
  sharedAcrossProjectsCount: number;
  sharedLogicalBytes: string;
  possibleExternalReferenceCount: number;
  unsupportedIdentityCount: number;
}

export const FileIdentitySummarySchema: z.ZodType<FileIdentitySummary> = z.object({
  uniqueIdentityCount: z.number().int().nonnegative(),
  hardLinkedIdentityCount: z.number().int().nonnegative(),
  observedHardLinkEntries: z.number().int().nonnegative(),
  sharedAcrossProjectsCount: z.number().int().nonnegative(),
  sharedLogicalBytes: z.string(),
  possibleExternalReferenceCount: z.number().int().nonnegative(),
  unsupportedIdentityCount: z.number().int().nonnegative(),
});

export const DUPLICATE_ANALYSIS_MODES = ["quick", "standard", "deep"] as const;
export type DuplicateAnalysisMode = (typeof DUPLICATE_ANALYSIS_MODES)[number];

export const DUPLICATE_VERIFICATION_LEVELS = [
  "size-candidate",
  "fingerprint-candidate",
  "hash-matched",
  "byte-verified",
] as const;
export type DuplicateVerificationLevel = (typeof DUPLICATE_VERIFICATION_LEVELS)[number];

export interface DuplicateFileMember {
  path: string;
  identityKey: string | null;
  volumeId: string;
  projectId: string | null;
  projectName: string | null;
  category: string;
  packageName: string | null;
  reportedNlink: number;
}

export const DuplicateFileMemberSchema: z.ZodType<DuplicateFileMember> = z.object({
  path: z.string(),
  identityKey: z.string().nullable(),
  volumeId: z.string(),
  projectId: z.string().nullable(),
  projectName: z.string().nullable(),
  category: z.string(),
  packageName: z.string().nullable(),
  reportedNlink: z.number().int().nonnegative(),
});

export interface DuplicateFileGroup {
  groupId: string;
  logicalBytes: string;
  distinctIdentityCount: number;
  observedPathCount: number;
  verificationLevel: DuplicateVerificationLevel;
  sha256: string | null;
  referencingProjectIds: string[];
  referencingPackages: string[];
  hasExistingHardLinkSharing: boolean;
  estimatedDuplicateLogicalBytes: string;
  allocationMeasurementAvailable: boolean;
  limitations: string[];
  members: DuplicateFileMember[];
}

export const DuplicateFileGroupSchema: z.ZodType<DuplicateFileGroup> = z.object({
  groupId: z.string(),
  logicalBytes: z.string(),
  distinctIdentityCount: z.number().int().nonnegative(),
  observedPathCount: z.number().int().nonnegative(),
  verificationLevel: z.enum(DUPLICATE_VERIFICATION_LEVELS),
  sha256: z.string().nullable(),
  referencingProjectIds: z.array(z.string()),
  referencingPackages: z.array(z.string()),
  hasExistingHardLinkSharing: z.boolean(),
  estimatedDuplicateLogicalBytes: z.string(),
  allocationMeasurementAvailable: z.boolean(),
  limitations: z.array(z.string()),
  members: z.array(DuplicateFileMemberSchema),
});

export interface DuplicateFilesReport {
  mode: DuplicateAnalysisMode;
  minFileBytes: string;
  candidatesEnumerated: number;
  zeroLengthSkipped: number;
  hardLinkedIdentitiesDeduplicated: number;
  sizeCandidateGroups: number;
  filesHashed: number;
  filesByteVerified: number;
  unstableFilesSkipped: number;
  groups: DuplicateFileGroup[];
  totalDuplicateLogicalBytes: string;
  warnings: string[];
}

export const DuplicateFilesReportSchema: z.ZodType<DuplicateFilesReport> = z.object({
  mode: z.enum(DUPLICATE_ANALYSIS_MODES),
  minFileBytes: z.string(),
  candidatesEnumerated: z.number().int().nonnegative(),
  zeroLengthSkipped: z.number().int().nonnegative(),
  hardLinkedIdentitiesDeduplicated: z.number().int().nonnegative(),
  sizeCandidateGroups: z.number().int().nonnegative(),
  filesHashed: z.number().int().nonnegative(),
  filesByteVerified: z.number().int().nonnegative(),
  unstableFilesSkipped: z.number().int().nonnegative(),
  groups: z.array(DuplicateFileGroupSchema),
  totalDuplicateLogicalBytes: z.string(),
  warnings: z.array(z.string()),
});

export type PackageInstallLayout =
  | "npm-flat"
  | "npm-nested"
  | "pnpm-virtual-store"
  | "yarn-node-modules"
  | "yarn-pnp"
  | "bun-node-modules"
  | "workspace-link"
  | "unknown";

export interface InstalledPackageInstance {
  instanceId: string;
  name: string;
  version: string;
  location: string;
  layout: PackageInstallLayout;
  projectId: string;
  projectName: string;
  packageManager: PackageManager;
  logicalBytes: string;
  uniqueObservedBytes: string;
  allocatedBytes: string | null;
  manifestPath: string | null;
  hasNativeBinaries: boolean;
  hasGeneratedArtifacts: boolean;
  hasPlatformConstraints: boolean;
  isIncompleteMetadata: boolean;
  contentFingerprintSha256: string | null;
  completeness: "complete" | "partial" | "unsupported";
}

export const InstalledPackageInstanceSchema: z.ZodType<InstalledPackageInstance> = z.object({
  instanceId: z.string(),
  name: z.string(),
  version: z.string(),
  location: z.string(),
  layout: z.enum([
    "npm-flat",
    "npm-nested",
    "pnpm-virtual-store",
    "yarn-node-modules",
    "yarn-pnp",
    "bun-node-modules",
    "workspace-link",
    "unknown",
  ]),
  projectId: z.string(),
  projectName: z.string(),
  packageManager: PackageManagerSchema,
  logicalBytes: z.string(),
  uniqueObservedBytes: z.string(),
  allocatedBytes: z.string().nullable(),
  manifestPath: z.string().nullable(),
  hasNativeBinaries: z.boolean(),
  hasGeneratedArtifacts: z.boolean(),
  hasPlatformConstraints: z.boolean(),
  isIncompleteMetadata: z.boolean(),
  contentFingerprintSha256: z.string().nullable(),
  completeness: z.enum(["complete", "partial", "unsupported"]),
});

export interface DuplicatePackageGroup {
  name: string;
  version: string;
  instanceCount: number;
  distinctContentGroupCount: number;
  hasContentMismatch: boolean;
  sharedIdentityCount: number;
  hasNativeBinaries: boolean;
  totalLogicalBytes: string;
  estimatedRedundantLogicalBytes: string;
  referencingProjectIds: string[];
  instances: InstalledPackageInstance[];
  notes: string[];
}

export const DuplicatePackageGroupSchema: z.ZodType<DuplicatePackageGroup> = z.object({
  name: z.string(),
  version: z.string(),
  instanceCount: z.number().int().nonnegative(),
  distinctContentGroupCount: z.number().int().nonnegative(),
  hasContentMismatch: z.boolean(),
  sharedIdentityCount: z.number().int().nonnegative(),
  hasNativeBinaries: z.boolean(),
  totalLogicalBytes: z.string(),
  estimatedRedundantLogicalBytes: z.string(),
  referencingProjectIds: z.array(z.string()),
  instances: z.array(InstalledPackageInstanceSchema),
  notes: z.array(z.string()),
});

export interface PackageVersionSpread {
  name: string;
  distinctVersions: string[];
  projectCount: number;
  instanceCount: number;
  totalLogicalBytes: string;
}

export const PackageVersionSpreadSchema: z.ZodType<PackageVersionSpread> = z.object({
  name: z.string(),
  distinctVersions: z.array(z.string()),
  projectCount: z.number().int().nonnegative(),
  instanceCount: z.number().int().nonnegative(),
  totalLogicalBytes: z.string(),
});

export interface DuplicatePackagesReport {
  totalPackageInstances: number;
  distinctPackageNames: number;
  duplicateVersionGroups: DuplicatePackageGroup[];
  multiVersionPackages: PackageVersionSpread[];
  unsupportedLayouts: Array<{
    projectId: string;
    path: string;
    layout: PackageInstallLayout;
    reason: string;
  }>;
  totalRedundantPackageLogicalBytes: string;
}

export const DuplicatePackagesReportSchema: z.ZodType<DuplicatePackagesReport> = z.object({
  totalPackageInstances: z.number().int().nonnegative(),
  distinctPackageNames: z.number().int().nonnegative(),
  duplicateVersionGroups: z.array(DuplicatePackageGroupSchema),
  multiVersionPackages: z.array(PackageVersionSpreadSchema),
  unsupportedLayouts: z.array(
    z.object({
      projectId: z.string(),
      path: z.string(),
      layout: z.enum([
        "npm-flat",
        "npm-nested",
        "pnpm-virtual-store",
        "yarn-node-modules",
        "yarn-pnp",
        "bun-node-modules",
        "workspace-link",
        "unknown",
      ]),
      reason: z.string(),
    }),
  ),
  totalRedundantPackageLogicalBytes: z.string(),
});

export interface DependencyMatrixFilter {
  projectId?: string | undefined;
  framework?: string | undefined;
  packageName?: string | undefined;
  packageVersion?: string | undefined;
  packageManager?: PackageManager | undefined;
  volumeId?: string | undefined;
  minBytes?: string | undefined;
  duplicatesOnly?: boolean | undefined;
  page?: number | undefined;
  pageSize?: number | undefined;
}

export interface DependencyMatrixRow {
  packageName: string;
  version: string;
  projectCount: number;
  instanceCount: number;
  declaredCount: number;
  installedCount: number;
  sharedIdentityCount: number;
  hasContentMismatch: boolean;
  totalLogicalBytes: string;
  projects: Array<{
    projectId: string;
    projectName: string;
    packageManager: PackageManager;
    kind: "declared" | "installed" | "both";
  }>;
}

export interface DependencyMatrixResult {
  totalMatchingPackages: number;
  page: number;
  pageSize: number;
  rows: DependencyMatrixRow[];
}

export type PackageStoreType =
  | "pnpm-cas-store"
  | "pnpm-virtual-store"
  | "npm-cache"
  | "yarn-cache"
  | "yarn-offline-cache"
  | "bun-cache";

export interface PackageStoreInfo {
  storeType: PackageStoreType;
  path: string;
  category: "shared-store" | "download-cache" | "virtual-store";
  logicalBytes: string;
  fileCount: number;
  hardLinkedFileCount: number;
  notes: string;
}

export const PackageStoreInfoSchema: z.ZodType<PackageStoreInfo> = z.object({
  storeType: z.enum([
    "pnpm-cas-store",
    "pnpm-virtual-store",
    "npm-cache",
    "yarn-cache",
    "yarn-offline-cache",
    "bun-cache",
  ]),
  path: z.string(),
  category: z.enum(["shared-store", "download-cache", "virtual-store"]),
  logicalBytes: z.string(),
  fileCount: z.number().int().nonnegative(),
  hardLinkedFileCount: z.number().int().nonnegative(),
  notes: z.string(),
});

export interface IncrementalScanStats {
  mode: "incremental" | "full" | "no-index" | "refresh";
  filesObserved: number;
  filesNewlyIndexed: number;
  filesChanged: number;
  filesReusedFromIndex: number;
  filesRequiringHashing: number;
  filesVerified: number;
  entriesSkipped: number;
  indexHits: number;
  indexMisses: number;
  elapsedMs: number;
}

export const IncrementalScanStatsSchema: z.ZodType<IncrementalScanStats> = z.object({
  mode: z.enum(["incremental", "full", "no-index", "refresh"]),
  filesObserved: z.number().int().nonnegative(),
  filesNewlyIndexed: z.number().int().nonnegative(),
  filesChanged: z.number().int().nonnegative(),
  filesReusedFromIndex: z.number().int().nonnegative(),
  filesRequiringHashing: z.number().int().nonnegative(),
  filesVerified: z.number().int().nonnegative(),
  entriesSkipped: z.number().int().nonnegative(),
  indexHits: z.number().int().nonnegative(),
  indexMisses: z.number().int().nonnegative(),
  elapsedMs: z.number().nonnegative(),
});

export interface IndexHealthStatus {
  databasePath: string;
  driver: "node:sqlite" | "sql.js" | "disabled";
  exists: boolean;
  healthy: boolean;
  schemaVersion: number;
  walModeEnabled: boolean;
  databaseBytes: number;
  diagnosticMessage: string;
}

export interface IndexStats {
  databasePath: string;
  driver: "node:sqlite" | "sql.js" | "disabled";
  schemaVersion: number;
  databaseBytes: number;
  scanRootsCount: number;
  scanSessionsCount: number;
  projectsCount: number;
  fileIdentitiesCount: number;
  contentHashesCount: number;
  packageInstancesCount: number;
  storageSnapshotsCount: number;
  lastSuccessfulScanAt: string | null;
  incompleteScansCount: number;
}

export interface StorageSnapshot {
  snapshotId: string;
  rootPath: string;
  scope: string;
  createdAt: string;
  mode: DuplicateAnalysisMode;
  completeness: "complete" | "partial";
  configFingerprint: string;
  projectCount: number;
  packageCount: number;
  logicalDependencyBytes: string;
  logicalCacheBytes: string;
  logicalBuildBytes: string;
  uniqueIdentityBytes: string;
  allocatedBytes: string | null;
  duplicateLogicalBytes: string;
}

export const StorageSnapshotSchema: z.ZodType<StorageSnapshot> = z.object({
  snapshotId: z.string(),
  rootPath: z.string(),
  scope: z.string(),
  createdAt: z.string(),
  mode: z.enum(DUPLICATE_ANALYSIS_MODES),
  completeness: z.enum(["complete", "partial"]),
  configFingerprint: z.string(),
  projectCount: z.number().int().nonnegative(),
  packageCount: z.number().int().nonnegative(),
  logicalDependencyBytes: z.string(),
  logicalCacheBytes: z.string(),
  logicalBuildBytes: z.string(),
  uniqueIdentityBytes: z.string(),
  allocatedBytes: z.string().nullable(),
  duplicateLogicalBytes: z.string(),
});

export interface SnapshotComparison {
  baselineSnapshotId: string;
  targetSnapshotId: string;
  compatible: boolean;
  incompatibilities: string[];
  dependencyDeltaBytes: string;
  cacheDeltaBytes: string;
  buildDeltaBytes: string;
  duplicateDeltaBytes: string;
  addedProjects: string[];
  removedProjects: string[];
  largestIncreases: Array<{ projectName: string; deltaBytes: string }>;
  notes: string[];
}

export type InactivityCategory =
  | "active-candidate"
  | "recently-modified"
  | "potentially-inactive"
  | "inactive-candidate"
  | "long-term-inactive-candidate"
  | "unknown";

export interface InactivityThresholds {
  activeMaxDays: number;
  recentMaxDays: number;
  potentiallyInactiveMaxDays: number;
  inactiveMaxDays: number;
}

export interface ProjectInactivityAssessment {
  projectId: string;
  projectName: string;
  category: InactivityCategory;
  daysSinceObservedSourceActivity: number | null;
  latestObservedSourceTimestamp: string | null;
  evidence: string[];
  note: string;
}

export const ProjectInactivityAssessmentSchema: z.ZodType<ProjectInactivityAssessment> = z.object({
  projectId: z.string(),
  projectName: z.string(),
  category: z.enum([
    "active-candidate",
    "recently-modified",
    "potentially-inactive",
    "inactive-candidate",
    "long-term-inactive-candidate",
    "unknown",
  ]),
  daysSinceObservedSourceActivity: z.number().int().nonnegative().nullable(),
  latestObservedSourceTimestamp: z.string().nullable(),
  evidence: z.array(z.string()),
  note: z.string(),
});

export type RecommendationCategory =
  | "repeated-package-contents"
  | "repeated-dependency-versions"
  | "large-inactive-dependencies"
  | "large-framework-caches"
  | "large-build-artifacts"
  | "existing-shared-utilization"
  | "pnpm-migration-opportunity"
  | "multiple-lockfiles"
  | "large-global-caches"
  | "oversized-dependency-directory";

export type RecommendationConfidence = "high" | "medium" | "low" | "unknown";
export type RecommendationRisk =
  "informational" | "low" | "moderate" | "high" | "requires-manual-review";

export interface StorageRecommendation {
  id: string;
  category: RecommendationCategory;
  title: string;
  description: string;
  evidence: string[];
  affectedProjectIds: string[];
  affectedPaths: string[];
  confidence: RecommendationConfidence;
  risk: RecommendationRisk;
  estimatedLogicalOpportunityBytes: string;
  overlapAdjustedLogicalOpportunityBytes: string;
  physicalMeasurementAvailable: boolean;
  prerequisites: string[];
  suggestedFutureAction: string;
  limitations: string[];
}

export const StorageRecommendationSchema: z.ZodType<StorageRecommendation> = z.object({
  id: z.string(),
  category: z.enum([
    "repeated-package-contents",
    "repeated-dependency-versions",
    "large-inactive-dependencies",
    "large-framework-caches",
    "large-build-artifacts",
    "existing-shared-utilization",
    "pnpm-migration-opportunity",
    "multiple-lockfiles",
    "large-global-caches",
    "oversized-dependency-directory",
  ]),
  title: z.string(),
  description: stringSchema(),
  evidence: z.array(z.string()),
  affectedProjectIds: z.array(z.string()),
  affectedPaths: z.array(z.string()),
  confidence: z.enum(["high", "medium", "low", "unknown"]),
  risk: z.enum(["informational", "low", "moderate", "high", "requires-manual-review"]),
  estimatedLogicalOpportunityBytes: z.string(),
  overlapAdjustedLogicalOpportunityBytes: z.string(),
  physicalMeasurementAvailable: z.boolean(),
  prerequisites: z.array(z.string()),
  suggestedFutureAction: z.string(),
  limitations: z.array(z.string()),
});

function stringSchema() {
  return z.string();
}

export type ReportFormat = "json" | "csv" | "html";

export interface OrbitAnalysisBundle {
  schemaVersion: typeof ORBIT_PHASE2_REPORT_SCHEMA_VERSION;
  phase1SchemaVersion: typeof ORBIT_REPORT_SCHEMA_VERSION;
  generatedAt: string;
  rootPath: string;
  mode: DuplicateAnalysisMode;
  redactedPaths: boolean;
  methodology: string[];
  projects: Project[];
  storageReport: StorageReport;
  measurements: SevenMeasurementsReport;
  identitySummary: FileIdentitySummary;
  duplicates: DuplicateFilesReport;
  packages: DuplicatePackagesReport;
  stores: PackageStoreInfo[];
  inactivity: ProjectInactivityAssessment[];
  recommendations: StorageRecommendation[];
  incrementalStats: IncrementalScanStats;
  history: StorageSnapshot[];
  diagnostics: ScanError[];
}

export const OrbitAnalysisBundleSchema: z.ZodType<OrbitAnalysisBundle> = z.object({
  schemaVersion: z.literal(ORBIT_PHASE2_REPORT_SCHEMA_VERSION),
  phase1SchemaVersion: z.literal(ORBIT_REPORT_SCHEMA_VERSION),
  generatedAt: z.string(),
  rootPath: z.string(),
  mode: z.enum(DUPLICATE_ANALYSIS_MODES),
  redactedPaths: z.boolean(),
  methodology: z.array(z.string()),
  projects: z.array(ProjectSchema),
  storageReport: StorageReportSchema,
  measurements: SevenMeasurementsReportSchema,
  identitySummary: FileIdentitySummarySchema,
  duplicates: DuplicateFilesReportSchema,
  packages: DuplicatePackagesReportSchema,
  stores: z.array(PackageStoreInfoSchema),
  inactivity: z.array(ProjectInactivityAssessmentSchema),
  recommendations: z.array(StorageRecommendationSchema),
  incrementalStats: IncrementalScanStatsSchema,
  history: z.array(StorageSnapshotSchema),
  diagnostics: z.array(ScanErrorSchema),
});

export function parseBigIntBytes(value: string | null | undefined): bigint {
  if (!value || !/^-?\d+$/.test(value)) {
    return 0n;
  }
  return BigInt(value);
}

export function bigIntToDecimalString(value: bigint | null | undefined): string | null {
  if (value === null || value === undefined) {
    return null;
  }
  return value.toString(10);
}
