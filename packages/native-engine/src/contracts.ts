import { z } from "zod";

export const NATIVE_PROTOCOL_VERSION = "1.0.0";
export const NATIVE_ENGINE_SCHEMA_VERSION = "5.0.0";
export const MAX_IPC_MESSAGE_BYTES = 4 * 1024 * 1024;

export const EngineModeSchema = z.enum(["auto", "native", "typescript"]);
export type EngineMode = z.infer<typeof EngineModeSchema>;

export const ExecutionProfileSchema = z.enum(["ECO", "BALANCED", "PERFORMANCE", "CUSTOM"]);
export type ExecutionProfile = z.infer<typeof ExecutionProfileSchema>;

export const EngineErrorCodeSchema = z.enum([
  "INVALID_ARGUMENT",
  "INVALID_CONFIGURATION",
  "INVALID_PATH",
  "PATH_NOT_FOUND",
  "PATH_NOT_DIRECTORY",
  "PERMISSION_DENIED",
  "FILESYSTEM_ERROR",
  "UNSUPPORTED_FILESYSTEM",
  "UNSUPPORTED_PLATFORM",
  "INVALID_MANIFEST",
  "METADATA_UNAVAILABLE",
  "FILE_CHANGED",
  "FILE_DISAPPEARED",
  "CANCELLED",
  "PARTIAL_RESULT",
  "QUEUE_CAPACITY_EXCEEDED",
  "RESOURCE_LIMIT_REACHED",
  "DATABASE_ERROR",
  "DATABASE_BUSY",
  "INDEX_UNAVAILABLE",
  "WATCHER_ERROR",
  "WATCHER_OVERFLOW",
  "ENGINE_UNAVAILABLE",
  "ENGINE_VERSION_MISMATCH",
  "PROTOCOL_ERROR",
  "IPC_DISCONNECTED",
  "TASK_NOT_FOUND",
  "TASK_CONFLICT",
  "NATIVE_OPERATION_FAILED",
  "INTERNAL_ERROR",
]);
export type EngineErrorCode = z.infer<typeof EngineErrorCodeSchema>;

export const EngineErrorSchema = z.object({
  code: EngineErrorCodeSchema,
  message: z.string(),
  recoverable: z.boolean(),
  osCode: z.number().nullable(),
  context: z.string().nullable(),
});
export type EngineError = z.infer<typeof EngineErrorSchema>;

export const EngineVersionSchema = z.object({
  engineVersion: z.string(),
  protocolVersion: z.string(),
  schemaVersion: z.string(),
  phase: z.string(),
});
export type EngineVersion = z.infer<typeof EngineVersionSchema>;

export const EngineCapabilitiesSchema = z.object({
  supportsNativeScan: z.boolean(),
  supportsNativeStorageAllocation: z.boolean(),
  supportsNativeDuplicateHashing: z.boolean(),
  supportsByteVerification: z.boolean(),
  supportsSqliteBatchContract: z.boolean(),
  supportsFilesystemWatcher: z.boolean(),
  supportsCooperativeCancellation: z.boolean(),
  supportsResourceProfiles: z.boolean(),
  requiresNodeRuntime: z.boolean(),
  telemetryEnabled: z.boolean(),
  limitations: z.array(z.string()),
});
export type EngineCapabilities = z.infer<typeof EngineCapabilitiesSchema>;

export const PlatformInformationSchema = z.object({
  os: z.string(),
  arch: z.string(),
  logicalCpus: z.number().int().positive(),
  physicalAllocationSupported: z.boolean(),
  hardLinkIdentitySupported: z.boolean(),
  symlinkFollowingDefault: z.boolean(),
  longPathsNote: z.string(),
});
export type PlatformInformation = z.infer<typeof PlatformInformationSchema>;

export const ResourceBudgetSchema = z.object({
  profile: ExecutionProfileSchema,
  maxTraversalWorkers: z.number().int().min(1).max(64),
  maxHashingWorkers: z.number().int().min(1).max(32),
  maxOpenFileHandles: z.number().int().min(1).max(4096),
  maxQueueDepth: z.number().int().min(1).max(200_000),
  streamingBufferBytes: z
    .number()
    .int()
    .min(4096)
    .max(8 * 1024 * 1024),
  databaseBatchSize: z.number().int().min(1).max(10_000),
  progressIntervalMs: z.number().int().nonnegative(),
  softMemoryBudgetMb: z.number().int().positive().nullable(),
});
export type ResourceBudget = z.infer<typeof ResourceBudgetSchema>;

export const ResourceMetricsSchema = z.object({
  activeTasks: z.number().int().nonnegative(),
  queuedTasks: z.number().int().nonnegative(),
  workerUtilizationHint: z.string().nullable(),
  processRssBytes: z.string().nullable(),
  cpuPercent: z.string().nullable(),
  activeProfile: ExecutionProfileSchema,
  softMemoryBudgetMb: z.number().int().positive().nullable(),
  throttledEvents: z.number().int().nonnegative(),
  limitations: z.array(z.string()),
});
export type ResourceMetrics = z.infer<typeof ResourceMetricsSchema>;

export const EngineHealthSchema = z.object({
  status: z.string(),
  version: EngineVersionSchema,
  platform: PlatformInformationSchema,
  capabilities: EngineCapabilitiesSchema,
  metrics: ResourceMetricsSchema,
  watcherEnabled: z.boolean(),
  watchedRoots: z.array(z.string()),
});
export type EngineHealth = z.infer<typeof EngineHealthSchema>;

export const IpcRequestEnvelopeSchema = z.object({
  protocolVersion: z.string(),
  requestId: z.string(),
  command: z.string(),
  payload: z.unknown(),
});
export type IpcRequestEnvelope = z.infer<typeof IpcRequestEnvelopeSchema>;

export const IpcResponseEnvelopeSchema = z.object({
  protocolVersion: z.string(),
  requestId: z.string(),
  ok: z.boolean(),
  result: z.unknown().nullable(),
  error: EngineErrorSchema.nullable(),
});
export type IpcResponseEnvelope = z.infer<typeof IpcResponseEnvelopeSchema>;

export const NativeProjectRecordSchema = z.object({
  id: z.string(),
  name: z.string(),
  path: z.string(),
  packageManager: z.string(),
  frameworks: z.array(z.string()),
  lockfilePaths: z.array(z.string()),
  dependencyCount: z.number().int().nonnegative(),
  devDependencyCount: z.number().int().nonnegative(),
  hasNodeModules: z.boolean(),
  hasGitRepository: z.boolean(),
  isWorkspaceRoot: z.boolean(),
  logicalDependencyBytes: z.string().nullable(),
  logicalCacheBytes: z.string().nullable(),
  logicalBuildBytes: z.string().nullable(),
  allocatedPhysicalBytes: z.string().nullable(),
  warnings: z.array(z.string()),
});

export const PrecisionByteMetricSchema = z.object({
  bytes: z.string().nullable(),
  quality: z.string(),
  method: z.string(),
  limitations: z.array(z.string()),
});

export const NativeStorageMeasurementsSchema = z.object({
  logicalStorage: PrecisionByteMetricSchema,
  uniqueIdentityStorage: PrecisionByteMetricSchema,
  allocatedStorage: PrecisionByteMetricSchema,
  sharedIdentityStorage: PrecisionByteMetricSchema,
  duplicateContentStorage: PrecisionByteMetricSchema,
  estimatedOptimizationOpportunity: PrecisionByteMetricSchema,
  confirmedRecoveredStorage: PrecisionByteMetricSchema,
});

export const NativeScanResultSchema = z.object({
  schemaVersion: z.string(),
  engine: z.string(),
  roots: z.array(z.string()),
  projects: z.array(NativeProjectRecordSchema),
  directoriesProcessed: z.number().int().nonnegative(),
  filesProcessed: z.number().int().nonnegative(),
  skippedSymlinks: z.number().int().nonnegative(),
  measurements: NativeStorageMeasurementsSchema,
  durationMs: z.number().int().nonnegative(),
  cancelled: z.boolean(),
  partial: z.boolean(),
  diagnostics: z.array(
    z.object({
      severity: z.string(),
      code: EngineErrorCodeSchema,
      message: z.string(),
      path: z.string().nullable(),
    }),
  ),
});
export type NativeScanResult = z.infer<typeof NativeScanResultSchema>;

export const NativeDuplicateResultSchema = z.object({
  schemaVersion: z.string(),
  candidatesScanned: z.number().int().nonnegative(),
  hardLinkedIdentitiesDeduplicated: z.number().int().nonnegative(),
  filesHashed: z.number().int().nonnegative(),
  filesByteVerified: z.number().int().nonnegative(),
  totalDuplicateLogicalBytes: z.string(),
  groups: z.array(
    z.object({
      groupId: z.string(),
      logicalBytes: z.string(),
      distinctIdentityCount: z.number().int().nonnegative(),
      observedPathCount: z.number().int().nonnegative(),
      sha256: z.string(),
      verificationLevel: z.string(),
      samplePaths: z.array(z.string()),
    }),
  ),
  durationMs: z.number().int().nonnegative(),
  cancelled: z.boolean(),
  diagnostics: z.array(
    z.object({
      severity: z.string(),
      code: EngineErrorCodeSchema,
      message: z.string(),
      path: z.string().nullable(),
    }),
  ),
});
export type NativeDuplicateResult = z.infer<typeof NativeDuplicateResultSchema>;

export function checkProtocolCompatibility(clientVersion: string, engineVersion: string): boolean {
  const cm = clientVersion.split(".")[0];
  const em = engineVersion.split(".")[0];
  return Boolean(cm && em && cm === em);
}

export function getDefaultResourceBudget(
  profile: ExecutionProfile,
  logicalCpus: number,
): ResourceBudget {
  const cpus = Math.max(1, logicalCpus);
  if (profile === "ECO") {
    return {
      profile,
      maxTraversalWorkers: 1,
      maxHashingWorkers: 1,
      maxOpenFileHandles: 32,
      maxQueueDepth: 512,
      streamingBufferBytes: 32 * 1024,
      databaseBatchSize: 128,
      progressIntervalMs: 250,
      softMemoryBudgetMb: 128,
    };
  }
  if (profile === "PERFORMANCE") {
    return {
      profile,
      maxTraversalWorkers: Math.min(8, Math.max(2, cpus)),
      maxHashingWorkers: Math.min(4, Math.max(2, cpus)),
      maxOpenFileHandles: 128,
      maxQueueDepth: 8192,
      streamingBufferBytes: 128 * 1024,
      databaseBatchSize: 1024,
      progressIntervalMs: 100,
      softMemoryBudgetMb: 512,
    };
  }
  return {
    profile,
    maxTraversalWorkers: Math.min(4, Math.max(1, cpus)),
    maxHashingWorkers: Math.min(2, Math.max(1, Math.floor(cpus / 2))),
    maxOpenFileHandles: 64,
    maxQueueDepth: 2048,
    streamingBufferBytes: 64 * 1024,
    databaseBatchSize: 512,
    progressIntervalMs: 150,
    softMemoryBudgetMb: 256,
  };
}
