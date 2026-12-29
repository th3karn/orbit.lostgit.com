import type { BigIntStats, Dirent } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { ORBIT_STORAGE_TARGETS, normalizePathKey, type StorageTargetSpec } from "@orbit/config";
import { createSilentLogger, type OrbitLogger } from "@orbit/logger";
import {
  ORBIT_REPORT_SCHEMA_VERSION,
  safeBigIntToByteNumber,
  type DirectoryUsage,
  type MeasurementAvailability,
  type Project,
  type StorageReport,
} from "@orbit/types";
import { mapDirectoryNameToCacheCategory } from "./duplicates.js";
import { defaultFileIdentityProvider, type FileIdentityProvider } from "./identity.js";
import { FileIdentityTracker } from "./identity/tracker.js";

export interface SeenFileRecord {
  logicalSize: bigint;
  allocatedPhysicalBytes: bigint | null;
  nlink: bigint;
  occurrences: number;
}

export class StorageMeasurementSession {
  readonly seenIdentities = new Map<string, SeenFileRecord>();
  readonly measuredDirectoryKeys = new Set<string>();
  readonly identityProvider: FileIdentityProvider;
  readonly tracker = new FileIdentityTracker();
  private unreliableIdentityEncountered = false;
  private missingPhysicalAllocationEncountered = false;

  constructor(identityProvider: FileIdentityProvider = defaultFileIdentityProvider) {
    this.identityProvider = identityProvider;
  }

  recordIdentity(
    identityKey: string | null,
    logicalSize: bigint,
    allocatedPhysicalBytes: bigint | null,
    nlink: bigint,
  ): { isFirstGlobalOccurrence: boolean } {
    if (allocatedPhysicalBytes === null) {
      this.missingPhysicalAllocationEncountered = true;
    }

    if (!identityKey) {
      this.unreliableIdentityEncountered = true;
      return { isFirstGlobalOccurrence: true };
    }

    const existing = this.seenIdentities.get(identityKey);
    if (existing) {
      existing.occurrences += 1;
      return { isFirstGlobalOccurrence: false };
    }

    this.seenIdentities.set(identityKey, {
      logicalSize,
      allocatedPhysicalBytes,
      nlink,
      occurrences: 1,
    });
    return { isFirstGlobalOccurrence: true };
  }

  get hasUnreliableIdentities(): boolean {
    return this.unreliableIdentityEncountered;
  }

  get hasMissingPhysicalAllocation(): boolean {
    return this.missingPhysicalAllocationEncountered;
  }
}

export interface MeasureDirectoryOptions {
  concurrency?: number;
  signal?: AbortSignal;
  followSymlinks?: boolean;
  logger?: OrbitLogger;
  session?: StorageMeasurementSession;
  projectId?: string | undefined;
}

interface LocalFileEntry {
  identityKey: string | null;
  nlink: bigint;
  logicalSize: bigint;
  allocatedPhysicalBytes: bigint | null;
}

async function runBounded<T>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T) => Promise<void>,
  signal?: AbortSignal,
): Promise<void> {
  if (items.length === 0) {
    return;
  }
  const limit = Math.max(1, Math.min(concurrency, items.length));
  let index = 0;

  const runners = Array.from({ length: limit }, async () => {
    while (index < items.length) {
      if (signal?.aborted) {
        return;
      }
      const current = items[index];
      index += 1;
      if (current !== undefined) {
        await worker(current);
      }
    }
  });

  await Promise.all(runners);
}

/**
 * Measures a single storage target directory (e.g., node_modules, .next, dist) without following
 * symlinks or Windows junctions by default.
 */
export async function measureDirectoryUsage(
  targetPath: string,
  spec: StorageTargetSpec,
  options: MeasureDirectoryOptions = {},
): Promise<DirectoryUsage> {
  const session = options.session ?? new StorageMeasurementSession();
  const logger = options.logger ?? createSilentLogger("storage");
  const followSymlinks = options.followSymlinks ?? false;
  const concurrency = Math.max(1, Math.min(32, options.concurrency ?? 8));
  const detailedCategory = mapDirectoryNameToCacheCategory(spec.name);

  const emptyResult = (
    exists: boolean,
    availability: MeasurementAvailability,
    unavailableReason: string | null,
    errors: string[] = [],
    skippedCount = 0,
  ): DirectoryUsage => ({
    name: spec.name,
    path: targetPath,
    category: spec.category,
    detailedCategory,
    exists,
    logicalBytes: exists ? 0 : null,
    uniqueContentEstimateBytes: exists ? 0 : null,
    allocatedPhysicalBytes: null,
    potentiallyReclaimableBytes: null,
    fileCount: 0,
    directoryCount: 0,
    skippedCount,
    hardLinkedFileCount: 0,
    availability,
    unavailableReason,
    errors,
  });

  if (options.signal?.aborted) {
    return emptyResult(false, "skipped", "Measurement cancelled");
  }

  let rootStat: BigIntStats;
  try {
    rootStat = await fs.lstat(targetPath, { bigint: true });
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT") {
      return emptyResult(false, "skipped", null);
    }
    return emptyResult(
      false,
      "unavailable",
      `Unable to inspect ${spec.name}: ${(error as Error).message}`,
      [(error as Error).message],
    );
  }

  if (rootStat.isSymbolicLink() && !followSymlinks) {
    return emptyResult(
      true,
      "skipped",
      "Skipped symbolic link or junction to prevent double counting and traversal loops",
      [],
      1,
    );
  }

  if (!rootStat.isDirectory()) {
    return emptyResult(true, "skipped", `${spec.name} is not a directory`, [], 1);
  }

  let logicalBytes = 0n;
  let uniqueInDirBytes = 0n;
  let allocatedInDirBytes = 0n;
  let physicalAvailableForAll = session.identityProvider.supportsPhysicalBlockAllocation;
  let inodeAvailableForAll = true;
  let fileCount = 0;
  let directoryCount = 1;
  let skippedCount = 0;
  let hardLinkedFileCount = 0;
  const errors: string[] = [];

  const localIdentityCounts = new Map<string, LocalFileEntry & { countInDir: number }>();
  const dirSeenUniqueIdentities = new Set<string>();
  const queue: string[] = [targetPath];

  while (queue.length > 0) {
    if (options.signal?.aborted) {
      return {
        name: spec.name,
        path: targetPath,
        category: spec.category,
        detailedCategory,
        exists: true,
        logicalBytes: safeBigIntToByteNumber(logicalBytes),
        uniqueContentEstimateBytes: inodeAvailableForAll
          ? safeBigIntToByteNumber(uniqueInDirBytes)
          : null,
        allocatedPhysicalBytes:
          physicalAvailableForAll && inodeAvailableForAll
            ? safeBigIntToByteNumber(allocatedInDirBytes)
            : null,
        potentiallyReclaimableBytes: null,
        fileCount,
        directoryCount,
        skippedCount,
        hardLinkedFileCount,
        availability: "partial",
        unavailableReason: "Measurement interrupted before completion",
        errors,
      };
    }

    const batch = queue.splice(0, concurrency);
    await runBounded(
      batch,
      concurrency,
      async (currentDir) => {
        let entries: Dirent[];
        try {
          entries = await fs.readdir(currentDir, { withFileTypes: true });
        } catch (error) {
          const message = `Failed to read ${currentDir}: ${(error as Error).message}`;
          errors.push(message);
          logger.debug(message);
          return;
        }

        for (const entry of entries) {
          if (options.signal?.aborted) {
            return;
          }
          const fullPath = path.join(currentDir, entry.name);

          if (entry.isSymbolicLink() && !followSymlinks) {
            skippedCount += 1;
            continue;
          }

          let entryStat: BigIntStats;
          try {
            entryStat = await fs.lstat(fullPath, { bigint: true });
          } catch (error) {
            const code = (error as NodeJS.ErrnoException).code;
            if (code === "ENOENT") {
              // File disappeared during active scan; treat as skipped entry rather than fatal failure
              skippedCount += 1;
              continue;
            }
            const message = `Failed to stat ${fullPath}: ${(error as Error).message}`;
            errors.push(message);
            continue;
          }

          if (entryStat.isSymbolicLink() && !followSymlinks) {
            skippedCount += 1;
            continue;
          }

          if (entryStat.isDirectory()) {
            directoryCount += 1;
            queue.push(fullPath);
            continue;
          }

          if (!entryStat.isFile()) {
            skippedCount += 1;
            continue;
          }

          fileCount += 1;
          const identity = session.identityProvider.inspect(entryStat);
          logicalBytes += identity.logicalSize;
          if (identity.nlink > 1n) {
            hardLinkedFileCount += 1;
          }

          session.recordIdentity(
            identity.identityKey,
            identity.logicalSize,
            identity.allocatedPhysicalBytes,
            identity.nlink,
          );
          session.tracker.recordObservation({
            volumeId: entryStat.dev.toString(),
            fileId: entryStat.ino > 0n ? entryStat.ino.toString() : null,
            filePath: fullPath,
            logicalBytes: identity.logicalSize,
            allocatedBytes: identity.allocatedPhysicalBytes,
            reportedNlink: identity.nlink,
            projectId: options.projectId ?? null,
            category: spec.category,
          });

          if (!identity.identityKey) {
            inodeAvailableForAll = false;
            uniqueInDirBytes += identity.logicalSize;
            physicalAvailableForAll = false;
          } else {
            if (!dirSeenUniqueIdentities.has(identity.identityKey)) {
              dirSeenUniqueIdentities.add(identity.identityKey);
              uniqueInDirBytes += identity.logicalSize;
              if (identity.allocatedPhysicalBytes !== null) {
                allocatedInDirBytes += identity.allocatedPhysicalBytes;
              } else {
                physicalAvailableForAll = false;
              }
            }

            const local = localIdentityCounts.get(identity.identityKey);
            if (local) {
              local.countInDir += 1;
            } else {
              localIdentityCounts.set(identity.identityKey, {
                ...identity,
                countInDir: 1,
              });
            }
          }
        }
      },
      options.signal,
    );
  }

  let potentiallyReclaimableBytes: number | null = null;
  if (inodeAvailableForAll) {
    let reclaimable = 0n;
    for (const entry of localIdentityCounts.values()) {
      if (BigInt(entry.countInDir) >= entry.nlink) {
        reclaimable += entry.allocatedPhysicalBytes ?? entry.logicalSize;
      }
    }
    potentiallyReclaimableBytes = safeBigIntToByteNumber(reclaimable);
  }

  const availability: MeasurementAvailability = errors.length > 0 ? "partial" : "measured";

  const unavailableReason = !physicalAvailableForAll
    ? "Physical disk block allocation is not exposed on this platform via standard Node.js stat APIs"
    : errors.length > 0
      ? `${errors.length} filesystem entries could not be inspected`
      : null;

  return {
    name: spec.name,
    path: targetPath,
    category: spec.category,
    detailedCategory,
    exists: true,
    logicalBytes: safeBigIntToByteNumber(logicalBytes),
    uniqueContentEstimateBytes: inodeAvailableForAll
      ? safeBigIntToByteNumber(uniqueInDirBytes)
      : null,
    allocatedPhysicalBytes:
      physicalAvailableForAll && inodeAvailableForAll
        ? safeBigIntToByteNumber(allocatedInDirBytes)
        : null,
    potentiallyReclaimableBytes,
    fileCount,
    directoryCount,
    skippedCount,
    hardLinkedFileCount,
    availability,
    unavailableReason,
    errors,
  };
}

export async function measureProjectStorage(
  projectPath: string,
  options: MeasureDirectoryOptions = {},
): Promise<{
  directories: DirectoryUsage[];
  logicalDependencyBytes: number;
  logicalCacheBytes: number;
  logicalBuildBytes: number;
  physicalSizeBytes: number | null;
  physicalSizeStatus: MeasurementAvailability;
  physicalSizeNote: string | null;
  hasNodeModules: boolean;
}> {
  const session = options.session ?? new StorageMeasurementSession();
  const directories: DirectoryUsage[] = [];

  for (const spec of ORBIT_STORAGE_TARGETS) {
    if (options.signal?.aborted) {
      break;
    }
    const candidatePath = path.join(projectPath, spec.name);
    const usage = await measureDirectoryUsage(candidatePath, spec, {
      ...options,
      session,
    });
    if (usage.exists) {
      directories.push(usage);
    }
  }

  let logicalDependencyBytes = 0;
  let logicalCacheBytes = 0;
  let logicalBuildBytes = 0;
  let hasNodeModules = false;
  let allPhysicalMeasured = directories.length > 0;
  let physicalSum = 0;

  for (const dir of directories) {
    if (dir.name === "node_modules" && dir.availability !== "skipped") {
      hasNodeModules = true;
    }
    const logical = dir.logicalBytes ?? 0;
    if (dir.category === "dependencies") {
      logicalDependencyBytes += logical;
    } else if (dir.category === "cache") {
      logicalCacheBytes += logical;
    } else {
      logicalBuildBytes += logical;
    }

    if (dir.allocatedPhysicalBytes === null) {
      allPhysicalMeasured = false;
    } else {
      physicalSum += dir.allocatedPhysicalBytes;
    }
  }

  const physicalSizeBytes = directories.length === 0 ? 0 : allPhysicalMeasured ? physicalSum : null;

  const physicalSizeStatus: MeasurementAvailability =
    directories.length === 0 ? "measured" : allPhysicalMeasured ? "measured" : "unavailable";

  const physicalSizeNote =
    directories.length === 0
      ? null
      : allPhysicalMeasured
        ? null
        : session.identityProvider.supportsPhysicalBlockAllocation
          ? "Physical size unavailable for one or more directories"
          : "Allocated physical disk blocks unavailable via Node.js fs.stat on Windows; logical and unique identity estimates are reported instead";

  return {
    directories,
    logicalDependencyBytes,
    logicalCacheBytes,
    logicalBuildBytes,
    physicalSizeBytes,
    physicalSizeStatus,
    physicalSizeNote,
    hasNodeModules,
  };
}

export function buildStorageReport(
  rootPath: string,
  projects: readonly Project[],
  session: StorageMeasurementSession,
  measureStorage: boolean,
): StorageReport {
  const seenDirectoryKeys = new Set<string>();
  let logicalDependencyBytes = 0;
  let logicalCacheBytes = 0;
  let logicalBuildBytes = 0;
  let activeProjects = 0;
  let missingDependencyProjects = 0;
  let projectsMeasured = 0;
  let projectsPartiallyMeasured = 0;
  let fileCount = 0;
  let directoryCount = 0;
  let skippedEntries = 0;
  let failedEntries = 0;

  for (const project of projects) {
    if (project.hasNodeModules) {
      activeProjects += 1;
    } else {
      missingDependencyProjects += 1;
    }

    const hasDirErrors = project.directories.some(
      (d) => d.errors.length > 0 || d.availability === "partial",
    );
    if (project.scanCompleteness === "partial" || hasDirErrors) {
      projectsPartiallyMeasured += 1;
    } else if (measureStorage) {
      projectsMeasured += 1;
    }

    for (const dir of project.directories) {
      const key = normalizePathKey(dir.path);
      if (seenDirectoryKeys.has(key)) {
        continue;
      }
      seenDirectoryKeys.add(key);

      fileCount += dir.fileCount;
      directoryCount += dir.directoryCount;
      skippedEntries += dir.skippedCount ?? 0;
      failedEntries += dir.errors.length;

      const logical = dir.logicalBytes ?? 0;
      if (dir.category === "dependencies") {
        logicalDependencyBytes += logical;
      } else if (dir.category === "cache") {
        logicalCacheBytes += logical;
      } else {
        logicalBuildBytes += logical;
      }
    }
  }

  const limitations: string[] = [];
  if (!measureStorage) {
    limitations.push("Storage measurement was disabled (--no-size); all byte totals are null.");
  }
  if (!session.identityProvider.supportsPhysicalBlockAllocation) {
    limitations.push(
      "Allocated physical disk block counts are unavailable on Windows through standard Node.js stat APIs; logical sizes and NTFS inode deduplication estimates are used.",
    );
  }
  if (session.hasUnreliableIdentities) {
    limitations.push(
      "One or more filesystems returned zero inode identifiers; unique content estimates may overcount files on those mounts.",
    );
  }
  limitations.push(
    "Hard links shared with global package stores outside the scanned root directory (such as a global pnpm store) remain referenced externally and are excluded from potentially reclaimable bytes.",
  );

  if (!measureStorage) {
    return {
      schemaVersion: ORBIT_REPORT_SCHEMA_VERSION,
      rootPath,
      generatedAt: new Date().toISOString(),
      totalProjects: projects.length,
      activeProjects,
      missingDependencyProjects,
      projectsMeasured: 0,
      projectsPartiallyMeasured: 0,
      logicalTotalBytes: null,
      logicalDependencyBytes: null,
      logicalCacheBytes: null,
      logicalBuildBytes: null,
      uniqueContentEstimateBytes: null,
      allocatedPhysicalBytes: null,
      potentiallyReclaimableBytes: null,
      confirmedRecoveredBytes: 0,
      fileCount: 0,
      directoryCount: 0,
      skippedEntries: 0,
      failedEntries: 0,
      sharedFileCount: 0,
      deduplicatedIdentityCount: 0,
      physicalMeasurementStatus: "skipped",
      limitations,
    };
  }

  let uniqueContentSum = 0n;
  let allocatedPhysicalSum = 0n;
  let potentiallyReclaimableSum = 0n;
  let sharedFileCount = 0;
  let deduplicatedIdentityCount = 0;

  for (const record of session.seenIdentities.values()) {
    uniqueContentSum += record.logicalSize;
    if (record.allocatedPhysicalBytes !== null) {
      allocatedPhysicalSum += record.allocatedPhysicalBytes;
    }
    if (record.occurrences > 1 || record.nlink > 1n) {
      sharedFileCount += 1;
    }
    if (record.occurrences > 1) {
      deduplicatedIdentityCount += 1;
    }
    if (BigInt(record.occurrences) >= record.nlink) {
      potentiallyReclaimableSum += record.allocatedPhysicalBytes ?? record.logicalSize;
    }
  }

  const physicalAvailable =
    session.identityProvider.supportsPhysicalBlockAllocation &&
    !session.hasMissingPhysicalAllocation &&
    !session.hasUnreliableIdentities;

  return {
    schemaVersion: ORBIT_REPORT_SCHEMA_VERSION,
    rootPath,
    generatedAt: new Date().toISOString(),
    totalProjects: projects.length,
    activeProjects,
    missingDependencyProjects,
    projectsMeasured,
    projectsPartiallyMeasured,
    logicalTotalBytes: logicalDependencyBytes + logicalCacheBytes + logicalBuildBytes,
    logicalDependencyBytes,
    logicalCacheBytes,
    logicalBuildBytes,
    uniqueContentEstimateBytes: session.hasUnreliableIdentities
      ? null
      : safeBigIntToByteNumber(uniqueContentSum),
    allocatedPhysicalBytes: physicalAvailable ? safeBigIntToByteNumber(allocatedPhysicalSum) : null,
    potentiallyReclaimableBytes: session.hasUnreliableIdentities
      ? null
      : safeBigIntToByteNumber(potentiallyReclaimableSum),
    confirmedRecoveredBytes: 0,
    fileCount,
    directoryCount,
    skippedEntries,
    failedEntries,
    sharedFileCount,
    deduplicatedIdentityCount,
    physicalMeasurementStatus: physicalAvailable ? "measured" : "unavailable",
    limitations,
  };
}
