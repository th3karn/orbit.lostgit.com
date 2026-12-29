import type { SnapshotComparison, StorageSnapshot } from "@orbit/types";
import { parseBigIntBytes } from "@orbit/types";

export interface SnapshotProjectTotal {
  projectId: string;
  projectName: string;
  canonicalPath: string;
  totalLogicalBytes: string;
}

function formatSignedDelta(delta: bigint): string {
  if (delta > 0n) return `+${delta.toString(10)}`;
  return delta.toString(10);
}

/**
 * Compares two persisted storage snapshots honestly, highlighting compatibility caveats such as
 * differing scan scopes, analysis modes, root paths, or partial scan completeness.
 */
export function compareStorageSnapshots(
  baseline: StorageSnapshot,
  target: StorageSnapshot,
  baselineProjects: readonly SnapshotProjectTotal[] = [],
  targetProjects: readonly SnapshotProjectTotal[] = [],
): SnapshotComparison {
  const incompatibilities: string[] = [];
  const notes: string[] = [];

  if (baseline.rootPath !== target.rootPath) {
    incompatibilities.push(
      `Root path changed (${baseline.rootPath} vs ${target.rootPath}); direct comparison reflects different directories.`,
    );
  }
  if (baseline.scope !== target.scope) {
    incompatibilities.push(
      `Scan scope mismatch (${baseline.scope} vs ${target.scope}); one snapshot measured a subset of the workspace.`,
    );
  }
  if (baseline.mode !== target.mode) {
    notes.push(
      `Duplicate analysis mode changed (${baseline.mode} -> ${target.mode}); duplicate totals are not strictly apples-to-apples.`,
    );
  }
  if (baseline.completeness === "partial" || target.completeness === "partial") {
    incompatibilities.push(
      "At least one snapshot is partial (cancelled or encountered permission/measurement errors); delta totals may reflect missing measurements rather than real disk changes.",
    );
  }

  const depDelta =
    parseBigIntBytes(target.logicalDependencyBytes) -
    parseBigIntBytes(baseline.logicalDependencyBytes);
  const cacheDelta =
    parseBigIntBytes(target.logicalCacheBytes) - parseBigIntBytes(baseline.logicalCacheBytes);
  const buildDelta =
    parseBigIntBytes(target.logicalBuildBytes) - parseBigIntBytes(baseline.logicalBuildBytes);
  const dupDelta =
    parseBigIntBytes(target.duplicateLogicalBytes) -
    parseBigIntBytes(baseline.duplicateLogicalBytes);

  const baselineByKey = new Map<string, SnapshotProjectTotal>();
  for (const p of baselineProjects) {
    baselineByKey.set(p.canonicalPath || p.projectId, p);
  }
  const targetByKey = new Map<string, SnapshotProjectTotal>();
  for (const p of targetProjects) {
    targetByKey.set(p.canonicalPath || p.projectId, p);
  }

  const addedProjects: string[] = [];
  const removedProjects: string[] = [];
  const increases: Array<{ projectName: string; delta: bigint }> = [];

  for (const [key, tProj] of targetByKey.entries()) {
    const bProj = baselineByKey.get(key);
    if (!bProj) {
      addedProjects.push(tProj.projectName);
      const tVal = parseBigIntBytes(tProj.totalLogicalBytes);
      if (tVal > 0n) {
        increases.push({ projectName: tProj.projectName, delta: tVal });
      }
      continue;
    }
    const delta =
      parseBigIntBytes(tProj.totalLogicalBytes) - parseBigIntBytes(bProj.totalLogicalBytes);
    if (delta > 0n) {
      increases.push({ projectName: tProj.projectName, delta });
    }
  }

  for (const [key, bProj] of baselineByKey.entries()) {
    if (!targetByKey.has(key)) {
      removedProjects.push(bProj.projectName);
    }
  }

  increases.sort((a, b) => (b.delta > a.delta ? 1 : b.delta < a.delta ? -1 : 0));

  return {
    baselineSnapshotId: baseline.snapshotId,
    targetSnapshotId: target.snapshotId,
    compatible: incompatibilities.length === 0,
    incompatibilities,
    dependencyDeltaBytes: formatSignedDelta(depDelta),
    cacheDeltaBytes: formatSignedDelta(cacheDelta),
    buildDeltaBytes: formatSignedDelta(buildDelta),
    duplicateDeltaBytes: formatSignedDelta(dupDelta),
    addedProjects: addedProjects.sort(),
    removedProjects: removedProjects.sort(),
    largestIncreases: increases.slice(0, 10).map((item) => ({
      projectName: item.projectName,
      deltaBytes: formatSignedDelta(item.delta),
    })),
    notes,
  };
}
