import type { StorageSnapshot } from "@orbit/types";
import { parseBigIntBytes } from "@orbit/types";

export interface StorageHistoryTrendPoint {
  snapshotId: string;
  createdAt: string;
  totalLogicalBytes: string;
  duplicateLogicalBytes: string;
  projectCount: number;
  completeness: "complete" | "partial";
}

export interface StorageHistorySummary {
  points: StorageHistoryTrendPoint[];
  netChangeBytes: string | null;
  warnings: string[];
}

export function summarizeStorageHistory(
  snapshots: readonly StorageSnapshot[],
): StorageHistorySummary {
  if (snapshots.length === 0) {
    return { points: [], netChangeBytes: null, warnings: [] };
  }

  const chronological = [...snapshots].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const points: StorageHistoryTrendPoint[] = chronological.map((snap) => {
    const total =
      parseBigIntBytes(snap.logicalDependencyBytes) +
      parseBigIntBytes(snap.logicalCacheBytes) +
      parseBigIntBytes(snap.logicalBuildBytes);
    return {
      snapshotId: snap.snapshotId,
      createdAt: snap.createdAt,
      totalLogicalBytes: total.toString(10),
      duplicateLogicalBytes: snap.duplicateLogicalBytes,
      projectCount: snap.projectCount,
      completeness: snap.completeness,
    };
  });

  const warnings: string[] = [];
  const scopes = new Set(chronological.map((s) => `${s.rootPath}::${s.scope}`));
  if (scopes.size > 1) {
    warnings.push("History contains snapshots from different roots or scan scopes.");
  }
  if (chronological.some((s) => s.completeness === "partial")) {
    warnings.push(
      "One or more snapshots are marked partial; trend values may exclude unreadable directories.",
    );
  }

  const first = points[0];
  const last = points[points.length - 1];
  let netChangeBytes: string | null = null;
  if (first && last && points.length >= 2) {
    const delta =
      parseBigIntBytes(last.totalLogicalBytes) - parseBigIntBytes(first.totalLogicalBytes);
    netChangeBytes = delta > 0n ? `+${delta.toString(10)}` : delta.toString(10);
  }

  return {
    points,
    netChangeBytes,
    warnings,
  };
}
