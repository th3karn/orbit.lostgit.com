import crypto from "node:crypto";
import type { Dirent } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import {
  ORBIT_EXCLUDED_DISCOVERY_DIRS,
  PROJECT_MARKER_FILES,
  normalizePathKey,
} from "@orbit/config";
import {
  PnpmAdapter,
  countManifestDependencies,
  detectPackageManagerForProject,
  parsePackageManifestFile,
} from "@orbit/dependencies";
import { createSilentLogger, type OrbitLogger } from "@orbit/logger";
import {
  StorageMeasurementSession,
  buildStorageReport,
  measureProjectStorage,
} from "@orbit/storage";
import {
  ORBIT_REPORT_SCHEMA_VERSION,
  OrbitError,
  ScanOptionsSchema,
  ScanRequestSchema,
  type Project,
  type ProjectStatus,
  type ProjectType,
  type ScanError,
  type ScanOptions,
  type ScanOptionsInput,
  type ScanProgress,
  type ScanRequest,
  type ScanResult,
  type ScanSummary,
  type WorkspaceMembership,
} from "@orbit/types";
import { detectFrameworksAndTechnologies } from "./frameworks.js";

const MARKER_SET = new Set<string>(PROJECT_MARKER_FILES);

interface DiscoveredCandidate {
  dirPath: string;
  canonicalPath: string;
  depth: number;
  markers: string[];
}

function createProjectId(canonicalPath: string): string {
  const hash = crypto.createHash("sha256").update(normalizePathKey(canonicalPath)).digest("hex");
  return `prj_${hash.slice(0, 16)}`;
}

async function directoryHasGit(projectDir: string): Promise<boolean> {
  try {
    await fs.lstat(path.join(projectDir, ".git"));
    return true;
  } catch {
    return false;
  }
}

function emitProgress(
  callback: ((progress: ScanProgress) => void) | undefined,
  progress: ScanProgress,
): void {
  if (!callback) {
    return;
  }
  try {
    callback(progress);
  } catch {
    // Progress listeners must not crash scanner execution
  }
}

async function runPool<T>(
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

  const workers = Array.from({ length: limit }, async () => {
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

  await Promise.all(workers);
}

function matchesWorkspacePattern(relativePosixPath: string, pattern: string): boolean {
  const cleanPattern = pattern.replace(/\\/g, "/").replace(/^\.\//, "").replace(/\/+$/, "");
  if (!cleanPattern || cleanPattern.startsWith("!")) {
    return false;
  }

  const escaped = cleanPattern
    .replace(/[.+^${}()|[\]\\]/g, "\\$&")
    .replace(/\*\*/g, "__DOUBLE_STAR__")
    .replace(/\*/g, "[^/]+")
    .replace(/__DOUBLE_STAR__/g, ".*");

  const regex = new RegExp(`^${escaped}$`);
  return regex.test(relativePosixPath);
}

function resolveWorkspaceRelationships(
  projects: Project[],
  rootPatternsByProjectId: Map<string, string[]>,
): void {
  const sortedByDepth = [...projects].sort((a, b) => a.path.length - b.path.length);

  for (const rootProject of sortedByDepth) {
    if (!rootProject.workspaceMembership.isWorkspaceRoot) {
      continue;
    }
    const patterns = rootPatternsByProjectId.get(rootProject.id) ?? [];
    for (const candidate of projects) {
      if (candidate.id === rootProject.id) {
        continue;
      }
      const rel = path.relative(rootProject.path, candidate.path);
      if (!rel || rel.startsWith("..") || path.isAbsolute(rel)) {
        continue;
      }
      const relPosix = rel.split(path.sep).join("/");
      const matches =
        patterns.length === 0 ||
        patterns.some((pattern) => matchesWorkspacePattern(relPosix, pattern));

      if (matches) {
        const existingRootLen = candidate.workspaceMembership.rootPath?.length ?? -1;
        if (rootProject.path.length > existingRootLen) {
          candidate.workspaceMembership = {
            ...candidate.workspaceMembership,
            isWorkspaceMember: true,
            rootProjectId: rootProject.id,
            rootPath: rootProject.path,
          };
          if (!candidate.workspaceMembership.isWorkspaceRoot) {
            candidate.projectType = "workspace-package";
          }
        }
      }
    }
  }
}

async function resolveVerifiedRoot(rootInput: string): Promise<string> {
  const resolvedRoot = path.resolve(rootInput);
  try {
    const rootLstat = await fs.lstat(resolvedRoot);
    if (rootLstat.isSymbolicLink()) {
      const targetStat = await fs.stat(resolvedRoot);
      if (!targetStat.isDirectory()) {
        throw new OrbitError({
          code: "PATH_NOT_DIRECTORY",
          message: `Scan target is not a directory: ${resolvedRoot}`,
          operation: "scan",
          safeContext: { root: resolvedRoot },
        });
      }
      return await fs.realpath(resolvedRoot);
    }
    if (!rootLstat.isDirectory()) {
      throw new OrbitError({
        code: "PATH_NOT_DIRECTORY",
        message: `Scan target is not a directory: ${resolvedRoot}`,
        operation: "scan",
        safeContext: { root: resolvedRoot },
      });
    }
    return await fs.realpath(resolvedRoot);
  } catch (error) {
    if (error instanceof OrbitError) {
      throw error;
    }
    const err = error as NodeJS.ErrnoException;
    const code =
      err.code === "ENOENT"
        ? "PATH_NOT_FOUND"
        : err.code === "EACCES" || err.code === "EPERM"
          ? "PERMISSION_DENIED"
          : "FILESYSTEM_ERROR";
    throw new OrbitError({
      code,
      message: `Cannot access scan directory "${resolvedRoot}": ${err.message}`,
      operation: "scan",
      safeContext: { root: resolvedRoot, errno: err.code ?? "UNKNOWN" },
      cause: error,
    });
  }
}

export interface ScanExecutionContext {
  logger?: OrbitLogger;
  storageSession?: StorageMeasurementSession;
}

export async function scanWorkspaces(
  rawRequest: ScanRequest,
  context: ScanExecutionContext = {},
): Promise<ScanResult> {
  const startedAtDate = new Date();
  const validation = ScanRequestSchema.safeParse(rawRequest);
  if (!validation.success) {
    throw new OrbitError({
      code: "INVALID_ARGUMENT",
      message: validation.error.issues[0]?.message ?? "Invalid scan request",
      operation: "scan",
    });
  }

  const parsed = validation.data;
  const logger = context.logger ?? createSilentLogger("scanner");

  const canonicalRoots: string[] = [];
  const seenRootKeys = new Set<string>();
  for (const rawRoot of parsed.roots) {
    const canonical = await resolveVerifiedRoot(rawRoot);
    const key = normalizePathKey(canonical);
    if (!seenRootKeys.has(key)) {
      seenRootKeys.add(key);
      canonicalRoots.push(canonical);
    }
  }

  const primaryRoot = canonicalRoots[0] ?? path.resolve(parsed.roots[0] ?? ".");
  const excludedDirs = new Set<string>([
    ...ORBIT_EXCLUDED_DISCOVERY_DIRS,
    ...(parsed.excludeDirs ?? []),
  ]);
  const errors: ScanError[] = [];

  const visitedCanonicalDirs = new Set<string>();
  const discoveredCandidates: DiscoveredCandidate[] = [];
  let visitedDirectories = 0;

  let frontier: Array<{ dirPath: string; depth: number }> = canonicalRoots.map((dirPath) => ({
    dirPath,
    depth: 0,
  }));

  while (frontier.length > 0) {
    if (rawRequest.signal?.aborted) {
      break;
    }

    const currentLevel = frontier;
    frontier = [];
    const nextLevel: Array<{ dirPath: string; depth: number }> = [];

    await runPool(
      currentLevel,
      parsed.concurrency,
      async ({ dirPath, depth }) => {
        if (rawRequest.signal?.aborted) {
          return;
        }

        let canonicalDir: string;
        try {
          canonicalDir = await fs.realpath(dirPath);
        } catch (error) {
          const err = error as NodeJS.ErrnoException;
          errors.push({
            path: dirPath,
            code: err.code ?? "REALPATH_ERROR",
            message: err.message,
            recoverable: true,
          });
          return;
        }

        const dirKey = normalizePathKey(canonicalDir);
        if (visitedCanonicalDirs.has(dirKey)) {
          return;
        }
        visitedCanonicalDirs.add(dirKey);
        visitedDirectories += 1;

        let entries: Dirent[];
        try {
          entries = await fs.readdir(dirPath, { withFileTypes: true });
        } catch (error) {
          const err = error as NodeJS.ErrnoException;
          errors.push({
            path: dirPath,
            code: err.code ?? "READDIR_ERROR",
            message: err.message,
            recoverable: true,
          });
          logger.debug("Skipping unreadable directory", { dirPath, code: err.code });
          return;
        }

        const markers: string[] = [];
        const childDirs: Array<{ dirPath: string; depth: number }> = [];

        for (const entry of entries) {
          if (rawRequest.signal?.aborted) {
            return;
          }
          if (MARKER_SET.has(entry.name) && !entry.isDirectory()) {
            markers.push(entry.name);
            continue;
          }

          if (excludedDirs.has(entry.name)) {
            continue;
          }

          const fullChild = path.join(dirPath, entry.name);
          if (entry.isSymbolicLink() && !parsed.followSymlinks) {
            continue;
          }

          let childStat;
          try {
            childStat = await fs.lstat(fullChild);
          } catch (error) {
            const err = error as NodeJS.ErrnoException;
            if (err.code === "ENOENT") {
              continue;
            }
            errors.push({
              path: fullChild,
              code: err.code ?? "LSTAT_ERROR",
              message: err.message,
              recoverable: true,
            });
            continue;
          }

          if (childStat.isSymbolicLink() && !parsed.followSymlinks) {
            continue;
          }

          if (childStat.isDirectory() && depth < parsed.maxDepth) {
            childDirs.push({ dirPath: fullChild, depth: depth + 1 });
          }
        }

        if (markers.length > 0) {
          discoveredCandidates.push({
            dirPath,
            canonicalPath: canonicalDir,
            depth,
            markers: markers.sort(),
          });
        }

        nextLevel.push(...childDirs);
        emitProgress(rawRequest.onProgress, {
          phase: "discovering",
          visitedDirectories,
          discoveredProjects: discoveredCandidates.length,
          measuredProjects: 0,
          currentPath: dirPath,
        });
      },
      rawRequest.signal,
    );

    frontier = nextLevel;
  }

  discoveredCandidates.sort((a, b) =>
    normalizePathKey(a.dirPath).localeCompare(normalizePathKey(b.dirPath)),
  );

  const storageSession = context.storageSession ?? new StorageMeasurementSession();
  const pnpmAdapter = new PnpmAdapter();
  const projects: Project[] = [];
  const rootPatternsByProjectId = new Map<string, string[]>();
  let measuredProjects = 0;

  await runPool(
    discoveredCandidates,
    parsed.concurrency,
    async (candidate) => {
      if (rawRequest.signal?.aborted) {
        return;
      }

      const packageJsonPath = path.join(candidate.dirPath, "package.json");
      const manifestResult = await parsePackageManifestFile(packageJsonPath);
      const manifest = manifestResult.manifest;
      const warnings: string[] = [];

      if (!manifestResult.exists) {
        warnings.push("Lockfile or workspace marker found without package.json");
      } else if (!manifestResult.valid && manifestResult.error) {
        warnings.push(manifestResult.error);
      }

      const pmDetection = await detectPackageManagerForProject(candidate.dirPath, manifest);
      warnings.push(...pmDetection.conflicts);

      const workspaceDetection = await pnpmAdapter.identifyWorkspaces(candidate.dirPath, manifest);
      const { frameworks, technologies } = await detectFrameworksAndTechnologies(
        candidate.dirPath,
        manifest,
      );
      const depCounts = manifest ? countManifestDependencies(manifest) : null;
      const hasGitRepository = await directoryHasGit(candidate.dirPath);

      let storageSummary = {
        directories: [] as Project["directories"],
        logicalDependencyBytes: null as number | null,
        logicalCacheBytes: null as number | null,
        logicalBuildBytes: null as number | null,
        physicalSizeBytes: null as number | null,
        physicalSizeStatus: "skipped" as Project["physicalSizeStatus"],
        physicalSizeNote: parsed.measureStorage
          ? null
          : ("Storage measurement disabled (--no-size)" as string | null),
        hasNodeModules: false,
      };

      const projectId = createProjectId(candidate.canonicalPath);
      const workspaceMembership: WorkspaceMembership = {
        isWorkspaceRoot: workspaceDetection.isWorkspaceRoot,
        isWorkspaceMember: false,
        rootProjectId: null,
        rootPath: null,
        workspacePatterns: workspaceDetection.patterns,
      };

      if (parsed.measureStorage) {
        const measured = await measureProjectStorage(candidate.dirPath, {
          concurrency: Math.min(4, parsed.concurrency),
          followSymlinks: parsed.followSymlinks,
          ...(rawRequest.signal ? { signal: rawRequest.signal } : {}),
          logger: logger.child("storage"),
          session: storageSession,
          projectId,
        });
        storageSummary = measured;
      } else {
        try {
          const nmStat = await fs.lstat(path.join(candidate.dirPath, "node_modules"));
          storageSummary.hasNodeModules = !nmStat.isSymbolicLink() && nmStat.isDirectory();
        } catch {
          storageSummary.hasNodeModules = false;
        }
      }

      let status: ProjectStatus = "active";
      if (!manifestResult.valid) {
        status = "malformed-manifest";
      } else if (pmDetection.conflicts.length > 0) {
        status = "conflicting-lockfiles";
      } else if (
        !storageSummary.hasNodeModules &&
        (depCounts?.dependencyCount ?? 0) + (depCounts?.devDependencyCount ?? 0) > 0
      ) {
        status = "missing-dependencies";
      }

      let projectType: ProjectType = "unknown";
      if (workspaceDetection.isWorkspaceRoot) {
        projectType = "monorepo-root";
      } else if (manifest?.private === false) {
        projectType = "library";
      } else if (manifest) {
        projectType = "application";
      }

      if (workspaceDetection.isWorkspaceRoot) {
        rootPatternsByProjectId.set(projectId, workspaceDetection.patterns);
      }

      const hasDirErrors = storageSummary.directories.some(
        (d) => d.errors.length > 0 || d.availability === "partial",
      );
      const scanCompleteness: Project["scanCompleteness"] = rawRequest.signal?.aborted
        ? "cancelled"
        : hasDirErrors || !manifestResult.valid
          ? "partial"
          : "complete";

      const fallbackName = path.basename(candidate.dirPath) || candidate.dirPath;
      const project: Project = {
        id: projectId,
        name: manifest?.name ?? fallbackName,
        path: candidate.dirPath,
        canonicalPath: candidate.canonicalPath,
        displayPath: candidate.dirPath,
        projectType,
        status,
        frameworks,
        technologies,
        packageManager: pmDetection.manager,
        declaredPackageManager: pmDetection.declaredPackageManager,
        lockfilePaths: pmDetection.lockfiles,
        dependencyCount: depCounts ? depCounts.dependencyCount : null,
        devDependencyCount: depCounts ? depCounts.devDependencyCount : null,
        peerDependencyCount: depCounts ? depCounts.peerDependencyCount : null,
        optionalDependencyCount: depCounts ? depCounts.optionalDependencyCount : null,
        nodeEngines: manifest?.enginesNode ?? null,
        hasNodeModules: storageSummary.hasNodeModules,
        logicalDependencyBytes: storageSummary.logicalDependencyBytes,
        logicalCacheBytes: storageSummary.logicalCacheBytes,
        logicalBuildBytes: storageSummary.logicalBuildBytes,
        physicalSizeBytes: storageSummary.physicalSizeBytes,
        physicalSizeStatus: storageSummary.physicalSizeStatus,
        physicalSizeNote: storageSummary.physicalSizeNote,
        directories: storageSummary.directories,
        lastModifiedAt: manifestResult.lastModifiedAt,
        hasGitRepository,
        workspaceMembership,
        scannedAt: new Date().toISOString(),
        scanCompleteness,
        warnings,
      };

      projects.push(project);
      measuredProjects += 1;

      emitProgress(rawRequest.onProgress, {
        phase: parsed.measureStorage ? "measuring" : "analyzing",
        visitedDirectories,
        discoveredProjects: discoveredCandidates.length,
        measuredProjects,
        currentPath: candidate.dirPath,
      });
    },
    rawRequest.signal,
  );

  projects.sort((a, b) => normalizePathKey(a.path).localeCompare(normalizePathKey(b.path)));
  resolveWorkspaceRelationships(projects, rootPatternsByProjectId);

  const cancelled = Boolean(rawRequest.signal?.aborted);
  const completedAtDate = new Date();
  const durationMs = Math.max(0, completedAtDate.getTime() - startedAtDate.getTime());
  const storageReport = buildStorageReport(
    primaryRoot,
    projects,
    storageSession,
    parsed.measureStorage,
  );

  const malformedProjects = projects.filter((p) => p.status === "malformed-manifest").length;
  const conflictingLockfileProjects = projects.filter(
    (p) => p.status === "conflicting-lockfiles",
  ).length;
  const hasRecoverableFailures =
    errors.length > 0 || malformedProjects > 0 || (storageReport.failedEntries ?? 0) > 0;

  const summary: ScanSummary = {
    totalProjects: storageReport.totalProjects,
    activeProjects: storageReport.activeProjects,
    missingDependencyProjects: storageReport.missingDependencyProjects,
    malformedProjects,
    conflictingLockfileProjects,
    durationMs,
    cancelled,
    hasRecoverableFailures,
  };

  emitProgress(rawRequest.onProgress, {
    phase: cancelled ? "cancelled" : "completed",
    visitedDirectories,
    discoveredProjects: discoveredCandidates.length,
    measuredProjects,
    currentPath: primaryRoot,
  });

  return {
    schemaVersion: ORBIT_REPORT_SCHEMA_VERSION,
    rootPath: primaryRoot,
    rootPaths: canonicalRoots,
    startedAt: startedAtDate.toISOString(),
    completedAt: completedAtDate.toISOString(),
    durationMs,
    cancelled,
    options: {
      maxDepth: parsed.maxDepth,
      concurrency: parsed.concurrency,
      measureStorage: parsed.measureStorage,
      followSymlinks: parsed.followSymlinks,
    },
    projects,
    storageReport,
    summary,
    errors,
  };
}

export async function scanProjects(
  rawOptions: ScanOptionsInput & Pick<ScanOptions, "signal" | "onProgress">,
  context: ScanExecutionContext = {},
): Promise<ScanResult> {
  const validation = ScanOptionsSchema.safeParse(rawOptions);
  if (!validation.success) {
    throw new OrbitError({
      code: "INVALID_ARGUMENT",
      message: validation.error.issues[0]?.message ?? "Invalid scan options",
      operation: "scan",
    });
  }

  return scanWorkspaces(
    {
      roots: [validation.data.root],
      maxDepth: validation.data.maxDepth,
      concurrency: validation.data.concurrency,
      measureStorage: validation.data.measureStorage,
      followSymlinks: validation.data.followSymlinks,
      excludeDirs: validation.data.excludeDirs,
      ...(rawOptions.signal ? { signal: rawOptions.signal } : {}),
      ...(rawOptions.onProgress ? { onProgress: rawOptions.onProgress } : {}),
    },
    context,
  );
}
