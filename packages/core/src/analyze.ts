import crypto from "node:crypto";
import path from "node:path";
import { PERFORMANCE_PROFILES } from "@orbit/config";
import { buildDependencyMatrix, collectDeclaredDependencies } from "@orbit/dependencies";
import {
  analyzeDuplicateFiles,
  analyzeInstalledPackagesDetailed,
  type CachedHashLookup,
  type CachedHashObserver,
} from "@orbit/duplicates";
import {
  buildContentHashCacheKey,
  OrbitIndexStore,
  type CachedContentHashRecord,
} from "@orbit/indexer";
import {
  assessProjectsInactivity,
  computeOverlapAdjustedOpportunityTotal,
  generateStorageRecommendations,
} from "@orbit/insights";
import { redactAnalysisBundle } from "@orbit/reports";
import type { OrbitLogger } from "@orbit/logger";
import { scanWorkspaces } from "@orbit/scanner";
import {
  buildSevenMeasurementsReport,
  inspectPackageStoreDirectory,
  StorageMeasurementSession,
} from "@orbit/storage";
import {
  ORBIT_PHASE2_REPORT_SCHEMA_VERSION,
  ORBIT_REPORT_SCHEMA_VERSION,
  type DependencyMatrixFilter,
  type DependencyMatrixResult,
  type DuplicateAnalysisMode,
  type InactivityThresholds,
  type IncrementalScanStats,
  type IndexHealthStatus,
  type InstalledPackageInstance,
  type OrbitAnalysisBundle,
  type OrbitConfig,
  type PackageStoreInfo,
  type PerformanceProfile,
  type ScanProgress,
  type ScanResult,
  type StorageSnapshot,
  type TrackedFileIdentity,
} from "@orbit/types";

export interface AnalyzeWorkspaceOptions {
  root: string;
  maxDepth?: number | undefined;
  concurrency?: number | undefined;
  measureStorage?: boolean | undefined;
  mode?: DuplicateAnalysisMode | undefined;
  minFileBytes?: bigint | undefined;
  includeSourceFiles?: boolean | undefined;
  indexMode?: "incremental" | "full" | "no-index" | "refresh" | undefined;
  indexPath?: string | undefined;
  scanScope?: string | undefined;
  profile?: PerformanceProfile | undefined;
  inactivityThresholds?: InactivityThresholds | undefined;
  minRecommendationBytes?: bigint | undefined;
  redactPaths?: boolean | undefined;
  storePaths?: readonly string[] | undefined;
  matrixFilter?: DependencyMatrixFilter | undefined;
  signal?: AbortSignal | undefined;
  onProgress?: ((event: ScanProgress) => void) | undefined;
}

export interface AnalyzeWorkspaceResult {
  bundle: OrbitAnalysisBundle;
  scanResult: ScanResult;
  identities: TrackedFileIdentity[];
  installedPackages: InstalledPackageInstance[];
  dependencyMatrix: DependencyMatrixResult;
  snapshot: StorageSnapshot | null;
  indexHealth: IndexHealthStatus | null;
}

export async function executeWorkspaceAnalysis(
  options: AnalyzeWorkspaceOptions,
  config: OrbitConfig,
  logger: OrbitLogger,
): Promise<AnalyzeWorkspaceResult> {
  const startedMs = Date.now();
  const profile = options.profile ?? "balanced";
  const profileLimits = PERFORMANCE_PROFILES[profile];
  const mode: DuplicateAnalysisMode = options.mode ?? "standard";
  const indexMode = options.indexMode ?? "incremental";
  const measureStorage = options.measureStorage ?? config.measureStorage;
  const maxDepth = options.maxDepth ?? config.maxDepth;
  const concurrency = options.concurrency ?? profileLimits.traversalConcurrency;
  const scanScope = options.scanScope ?? "full-root";

  let store: OrbitIndexStore | null = null;
  if (indexMode !== "no-index") {
    store = await OrbitIndexStore.open(options.indexPath);
  }

  try {
    const storageSession = new StorageMeasurementSession();
    const scanResult = await scanWorkspaces(
      {
        roots: [options.root],
        maxDepth,
        concurrency,
        measureStorage,
        followSymlinks: config.followSymlinks,
        excludeDirs: config.excludeDirs,
        ...(options.signal ? { signal: options.signal } : {}),
        ...(options.onProgress ? { onProgress: options.onProgress } : {}),
      },
      { logger: logger.child("scanner"), storageSession },
    );

    const storePaths = new Set<string>(options.storePaths ?? []);
    storePaths.add(path.join(scanResult.rootPath, ".pnpm-store"));
    for (const proj of scanResult.projects) {
      storePaths.add(path.join(proj.path, "node_modules", ".pnpm"));
    }

    const stores: PackageStoreInfo[] = [];
    for (const sp of storePaths) {
      if (options.signal?.aborted) break;
      const inspected = await inspectPackageStoreDirectory(sp, options.signal);
      if (inspected) {
        stores.push(inspected);
      }
    }

    let filesReusedFromIndex = 0;
    let filesRequiringHashing = 0;
    let indexHits = 0;
    let indexMisses = 0;
    const newlyHashedRecords: CachedContentHashRecord[] = [];

    const lookupCachedHash: CachedHashLookup | undefined =
      store && indexMode === "incremental"
        ? (candidate) => {
            const hit = store.lookupCachedHash({
              volumeId: candidate.volumeId,
              fileId: candidate.fileId,
              path: candidate.path,
              logicalBytes: candidate.size,
              mtimeMs: String(candidate.mtimeMs),
            });
            if (hit) {
              indexHits += 1;
              filesReusedFromIndex += 1;
            } else {
              indexMisses += 1;
              filesRequiringHashing += 1;
            }
            return hit;
          }
        : undefined;

    const onHashed: CachedHashObserver | undefined = store
      ? (candidate, sha256) => {
          if (!lookupCachedHash) {
            filesRequiringHashing += 1;
          }
          newlyHashedRecords.push({
            cacheKey: buildContentHashCacheKey({
              volumeId: candidate.volumeId,
              fileId: candidate.fileId,
              path: candidate.path,
            }),
            volumeId: candidate.volumeId,
            fileId: candidate.fileId,
            path: candidate.path,
            logicalBytes: candidate.size.toString(10),
            mtimeMs: String(candidate.mtimeMs),
            ctimeMs: String(candidate.ctimeMs),
            sha256,
            verifiedAt: new Date().toISOString(),
          });
        }
      : undefined;

    const duplicates = await analyzeDuplicateFiles(scanResult.projects, {
      mode,
      hashingConcurrency: profileLimits.hashingConcurrency,
      verificationConcurrency: profileLimits.verificationConcurrency,
      ...(options.minFileBytes !== undefined ? { minFileBytes: options.minFileBytes } : {}),
      ...(options.includeSourceFiles !== undefined
        ? { includeSourceFiles: options.includeSourceFiles }
        : {}),
      ...(lookupCachedHash ? { lookupCachedHash } : {}),
      ...(onHashed ? { onHashed } : {}),
      ...(options.signal ? { signal: options.signal } : {}),
    });

    const { report: packagesReport, instances: installedPackages } =
      await analyzeInstalledPackagesDetailed(scanResult.projects, {
        computeContentFingerprints: mode !== "quick",
        ...(options.signal ? { signal: options.signal } : {}),
      });

    const declaredDeps = await collectDeclaredDependencies(scanResult.projects, {
      concurrency: profileLimits.metadataConcurrency,
      ...(options.signal ? { signal: options.signal } : {}),
    });

    const trackedIdentities = storageSession.tracker.getTrackedIdentities();
    const identitySummary = storageSession.tracker.getSummary();
    const uniqueBytes = storageSession.tracker.computeUniqueLogicalBytes();
    const allocatedBytes = storageSession.tracker.computeAllocatedBytes().total;

    const volumeIdsByProject = new Map<string, Set<string>>();
    for (const idItem of trackedIdentities) {
      for (const projId of idItem.referencingProjectIds) {
        let set = volumeIdsByProject.get(projId);
        if (!set) {
          set = new Set<string>();
          volumeIdsByProject.set(projId, set);
        }
        set.add(idItem.volumeId);
      }
    }

    const dependencyMatrix = buildDependencyMatrix(
      {
        projects: scanResult.projects,
        packagesReport,
        installedInstances: installedPackages,
        declaredDependenciesByProject: declaredDeps,
        volumeIdsByProject,
      },
      options.matrixFilter,
    );

    const inactivity = assessProjectsInactivity(scanResult.projects, {
      ...(options.inactivityThresholds ? { thresholds: options.inactivityThresholds } : {}),
    });

    const preliminaryMeasurements = buildSevenMeasurementsReport({
      storageReport: scanResult.storageReport,
      identitySummary,
      duplicatesReport: duplicates,
      uniqueBytes,
      allocatedBytes,
      estimatedOptimizationBytes: 0n,
    });

    const recommendations = generateStorageRecommendations({
      projects: scanResult.projects,
      measurements: preliminaryMeasurements,
      identitySummary,
      duplicates,
      packages: packagesReport,
      stores,
      inactivity,
      ...(options.minRecommendationBytes !== undefined
        ? { minDirectoryThresholdBytes: options.minRecommendationBytes }
        : {}),
    });

    const totalOptimizationBytes = computeOverlapAdjustedOpportunityTotal(recommendations);
    const measurements = buildSevenMeasurementsReport({
      storageReport: scanResult.storageReport,
      identitySummary,
      duplicatesReport: duplicates,
      uniqueBytes,
      allocatedBytes,
      estimatedOptimizationBytes: totalOptimizationBytes,
    });

    const elapsedMs = Math.max(0, Date.now() - startedMs);
    const incrementalStats: IncrementalScanStats = {
      mode: indexMode,
      filesObserved: scanResult.storageReport.fileCount ?? 0,
      filesNewlyIndexed: newlyHashedRecords.length,
      filesChanged: 0,
      filesReusedFromIndex,
      filesRequiringHashing:
        filesRequiringHashing > 0 ? filesRequiringHashing : duplicates.filesHashed,
      filesVerified: duplicates.filesByteVerified,
      entriesSkipped: scanResult.storageReport.skippedEntries ?? 0,
      indexHits,
      indexMisses,
      elapsedMs,
    };

    const methodology: string[] = [
      "Orbit separates Logical Storage, Unique Identity Storage, Allocated Storage, Shared Identity Storage, Duplicate Content Storage, Estimated Optimization Opportunity, and Confirmed Recovered Storage.",
      "Hard-linked entries sharing identical (volume, fileId) are counted once in unique identity totals and excluded from duplicate file candidates.",
      `Duplicate analysis ran in "${mode}" mode; byte-verified status requires streaming SHA-256 match followed by streaming byte-for-byte comparison.`,
      "Phase 02 performs strictly read-only analysis; zero files or dependencies are modified or deleted (Confirmed Recovered Storage is unavailable).",
      ...scanResult.storageReport.limitations,
    ];

    const declaredReferences: Array<{
      projectId: string;
      packageName: string;
      versionSpec: string;
      section: string;
    }> = [];
    for (const [projId, list] of declaredDeps.entries()) {
      for (const item of list) {
        declaredReferences.push({
          projectId: projId,
          packageName: item.name,
          versionSpec: item.versionSpec,
          section: item.section,
        });
      }
    }

    const baseBundle: OrbitAnalysisBundle = {
      schemaVersion: ORBIT_PHASE2_REPORT_SCHEMA_VERSION,
      phase1SchemaVersion: ORBIT_REPORT_SCHEMA_VERSION,
      generatedAt: new Date().toISOString(),
      rootPath: scanResult.rootPath,
      mode,
      redactedPaths: false,
      methodology,
      projects: scanResult.projects,
      storageReport: scanResult.storageReport,
      measurements,
      identitySummary,
      duplicates,
      packages: packagesReport,
      stores,
      inactivity,
      recommendations,
      incrementalStats,
      history: [],
      diagnostics: scanResult.errors,
    };

    let snapshot: StorageSnapshot | null = null;
    let indexHealth: IndexHealthStatus | null = null;
    if (store && !options.signal?.aborted) {
      const configFingerprint = crypto
        .createHash("sha256")
        .update(JSON.stringify({ mode, maxDepth, measureStorage, scanScope }))
        .digest("hex")
        .slice(0, 16);

      snapshot = await store.persistAnalysis({
        bundle: baseBundle,
        scope: scanScope,
        configFingerprint,
        identities: trackedIdentities,
        installedPackages,
        declaredReferences,
        newlyHashedFiles: newlyHashedRecords,
      });

      baseBundle.history = store.listSnapshots(scanResult.rootPath, 25);
      indexHealth = await store.getHealth();
    }

    const finalBundle = options.redactPaths ? redactAnalysisBundle(baseBundle) : baseBundle;

    return {
      bundle: finalBundle,
      scanResult,
      identities: trackedIdentities,
      installedPackages,
      dependencyMatrix,
      snapshot,
      indexHealth,
    };
  } finally {
    await store?.close().catch(() => undefined);
  }
}
