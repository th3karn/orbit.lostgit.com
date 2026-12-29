import { ORBIT_STORAGE_TARGETS, normalizePathKey } from "@orbit/config";
import type { CacheEntry, CleanupCandidate, CleanupPlan, Project } from "@orbit/types";

const TARGET_BY_NAME = new Map(ORBIT_STORAGE_TARGETS.map((spec) => [spec.name, spec]));

export function collectCacheEntries(projects: readonly Project[]): CacheEntry[] {
  const seenPaths = new Set<string>();
  const entries: CacheEntry[] = [];

  for (const project of projects) {
    for (const dir of project.directories) {
      if (!dir.exists || dir.category === "dependencies") {
        continue;
      }
      const key = normalizePathKey(dir.path);
      if (seenPaths.has(key)) {
        continue;
      }
      seenPaths.add(key);

      const spec = TARGET_BY_NAME.get(dir.name);
      entries.push({
        id: `${project.id}:${dir.name}`,
        projectId: project.id,
        projectName: project.name,
        directoryName: dir.name,
        path: dir.path,
        category: dir.category,
        logicalBytes: dir.logicalBytes,
        regenerable: spec?.regenerable ?? true,
        safeToAnalyze: dir.availability !== "skipped",
        notes: spec?.description ?? "Generated framework or build output",
      });
    }
  }

  return entries;
}

/**
 * Generates a read-only dry-run cleanup plan without executing any filesystem deletion.
 */
export function buildDryRunCleanupPlan(
  rootPath: string,
  projects: readonly Project[],
): CleanupPlan {
  const seenPaths = new Set<string>();
  const candidates: CleanupCandidate[] = [];
  const warnings: string[] = [
    "Phase 1 cleanup planning is read-only. Execution is disabled until Phase 2/3 verification.",
  ];
  let totalLogicalCandidateBytes = 0;
  let totalReclaimable = 0;
  let allReclaimableKnown = true;

  for (const project of projects) {
    const hasValidLockfile = project.lockfilePaths.length > 0;
    for (const dir of project.directories) {
      if (!dir.exists || dir.availability === "skipped") {
        continue;
      }
      const key = normalizePathKey(dir.path);
      if (seenPaths.has(key)) {
        continue;
      }
      seenPaths.add(key);

      const requiresLockfileVerification = dir.category === "dependencies";
      const blockedReason =
        requiresLockfileVerification && !hasValidLockfile
          ? "No lockfile detected; removing node_modules could alter dependency resolution on restore"
          : project.status === "malformed-manifest"
            ? "Project has a malformed or missing package.json manifest"
            : null;

      totalLogicalCandidateBytes += dir.logicalBytes ?? 0;
      if (dir.potentiallyReclaimableBytes === null) {
        allReclaimableKnown = false;
      } else {
        totalReclaimable += dir.potentiallyReclaimableBytes;
      }

      candidates.push({
        id: `${project.id}:${dir.name}`,
        projectId: project.id,
        projectName: project.name,
        targetPath: dir.path,
        directoryName: dir.name,
        category: dir.category,
        logicalBytes: dir.logicalBytes,
        estimatedReclaimableBytes: dir.potentiallyReclaimableBytes,
        requiresLockfileVerification,
        hasValidLockfile,
        blockedReason,
      });
    }
  }

  return {
    createdAt: new Date().toISOString(),
    rootPath,
    dryRunOnly: true,
    executionEnabled: false,
    candidates,
    totalLogicalCandidateBytes,
    totalEstimatedReclaimableBytes:
      candidates.length === 0 ? 0 : allReclaimableKnown ? totalReclaimable : null,
    warnings,
  };
}
