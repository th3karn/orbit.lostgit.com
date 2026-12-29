import fs from "node:fs/promises";
import path from "node:path";
import type { SelfHostDataClass } from "./contracts.js";

export interface DataClassUsage {
  readonly dataClass: SelfHostDataClass;
  readonly directory: string;
  readonly logicalBytes: number;
  readonly uniqueInodeBytes: number | null;
  readonly fileCount: number;
  readonly durable: boolean;
}

export interface StorageAccountingReport {
  readonly measuredAt: string;
  readonly totalLogicalBytes: number;
  readonly totalUniqueBytes: number | null;
  readonly classes: readonly DataClassUsage[];
  readonly cacheBudgetBytes: number;
  readonly cacheUsedBytes: number;
  readonly lowDiskWarningBytes: number;
  readonly freeDiskBytes: number | null;
  readonly lowDiskWarning: boolean;
  readonly backpressureActive: boolean;
  readonly warnings: readonly string[];
}

export interface CacheEvictionDryRunReport {
  readonly candidates: readonly {
    readonly relativePath: string;
    readonly dataClass: "dependency-cache" | "build-cache";
    readonly sizeBytes: number;
    readonly reason: string;
  }[];
  readonly preserved: readonly {
    readonly relativePath: string;
    readonly reason: string;
  }[];
  readonly reclaimableBytes: number;
}

async function walkDirMeasure(root: string): Promise<{
  readonly logicalBytes: number;
  readonly uniqueInodeBytes: number | null;
  readonly fileCount: number;
}> {
  const seenInodes = new Set<string>();
  let logicalBytes = 0;
  let uniqueInodeBytes = 0;
  let inodeReliable = true;
  let fileCount = 0;

  async function visit(dir: string): Promise<void> {
    const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await visit(full);
      } else if (entry.isFile()) {
        const st = await fs.stat(full).catch(() => null);
        if (!st) continue;
        logicalBytes += st.size;
        fileCount += 1;
        if (st.ino && st.dev) {
          const key = `${st.dev}:${st.ino}`;
          if (!seenInodes.has(key)) {
            seenInodes.add(key);
            uniqueInodeBytes += st.size;
          }
        } else {
          inodeReliable = false;
        }
      }
    }
  }

  await visit(root);
  return {
    logicalBytes,
    uniqueInodeBytes: fileCount === 0 ? 0 : inodeReliable ? uniqueInodeBytes : null,
    fileCount,
  };
}

export async function measureStorageByClass(params: {
  readonly dataDir: string;
  readonly cacheBudgetBytes: number;
  readonly lowDiskWarningBytes: number;
  readonly freeDiskBytesOverride?: number | null;
}): Promise<StorageAccountingReport> {
  const specs: ReadonlyArray<{ dataClass: SelfHostDataClass; sub: string; durable: boolean }> = [
    { dataClass: "studio-files", sub: "studio-files", durable: true },
    { dataClass: "retained-artifacts", sub: "objects", durable: true },
    { dataClass: "durable-snapshots", sub: "snapshots", durable: true },
    { dataClass: "dependency-cache", sub: path.join("cache", "deps"), durable: false },
    { dataClass: "build-cache", sub: path.join("cache", "builds"), durable: false },
    { dataClass: "logs", sub: "logs", durable: false },
  ];

  const classes: DataClassUsage[] = [];
  let totalLogicalBytes = 0;
  let totalUniqueBytes: number | null = 0;

  for (const spec of specs) {
    const dir = path.join(params.dataDir, spec.sub);
    const m = await walkDirMeasure(dir);
    classes.push({
      dataClass: spec.dataClass,
      directory: spec.sub.replace(/\\/g, "/"),
      logicalBytes: m.logicalBytes,
      uniqueInodeBytes: m.uniqueInodeBytes,
      fileCount: m.fileCount,
      durable: spec.durable,
    });
    totalLogicalBytes += m.logicalBytes;
    if (totalUniqueBytes !== null && m.uniqueInodeBytes !== null) {
      totalUniqueBytes += m.uniqueInodeBytes;
    } else {
      totalUniqueBytes = null;
    }
  }

  const cacheUsedBytes = classes
    .filter((c) => c.dataClass === "dependency-cache" || c.dataClass === "build-cache")
    .reduce((sum, c) => sum + c.logicalBytes, 0);

  let freeDiskBytes: number | null = null;
  if (params.freeDiskBytesOverride !== undefined) {
    freeDiskBytes = params.freeDiskBytesOverride;
  } else {
    try {
      const statfs = await fs.statfs(params.dataDir);
      freeDiskBytes = Number(statfs.bavail) * Number(statfs.bsize);
    } catch {
      freeDiskBytes = null;
    }
  }

  const lowDiskWarning = freeDiskBytes !== null && freeDiskBytes <= params.lowDiskWarningBytes;
  const backpressureActive = cacheUsedBytes >= params.cacheBudgetBytes || lowDiskWarning;

  const warnings: string[] = [];
  if (lowDiskWarning && freeDiskBytes !== null) {
    warnings.push(
      `Low disk space: ${freeDiskBytes} bytes free (threshold ${params.lowDiskWarningBytes} bytes).`,
    );
  }
  if (cacheUsedBytes >= params.cacheBudgetBytes) {
    warnings.push(
      `Disposable cache (${cacheUsedBytes} bytes) meets or exceeds budget (${params.cacheBudgetBytes} bytes).`,
    );
  }

  return {
    measuredAt: new Date().toISOString(),
    totalLogicalBytes,
    totalUniqueBytes,
    classes,
    cacheBudgetBytes: params.cacheBudgetBytes,
    cacheUsedBytes,
    lowDiskWarningBytes: params.lowDiskWarningBytes,
    freeDiskBytes,
    lowDiskWarning,
    backpressureActive,
    warnings,
  };
}

/**
 * Dry-run cache eviction planner.
 * Protects all durable data classes, retained artifact IDs, and active job keys.
 */
export async function planCacheEvictionDryRun(params: {
  readonly dataDir: string;
  readonly activeCacheKeys: ReadonlySet<string>;
  readonly retainedArtifactIds: ReadonlySet<string>;
}): Promise<CacheEvictionDryRunReport> {
  const candidates: Array<{
    readonly relativePath: string;
    readonly dataClass: "dependency-cache" | "build-cache";
    readonly sizeBytes: number;
    readonly reason: string;
  }> = [];
  const preserved: Array<{ readonly relativePath: string; readonly reason: string }> = [];

  for (const retainedId of params.retainedArtifactIds) {
    preserved.push({
      relativePath: `objects/${retainedId}`,
      reason: "Retained durable artifact — protected from cache eviction.",
    });
  }

  for (const kind of ["dependency-cache", "build-cache"] as const) {
    const sub =
      kind === "dependency-cache" ? path.join("cache", "deps") : path.join("cache", "builds");
    const root = path.join(params.dataDir, sub);
    const entries = await fs.readdir(root, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;
      const full = path.join(root, entry.name);
      const rel = `${sub.replace(/\\/g, "/")}/${entry.name}`;
      if (params.activeCacheKeys.has(entry.name)) {
        preserved.push({
          relativePath: rel,
          reason: "Referenced by an active job or retained cache entry.",
        });
        continue;
      }
      let sizeBytes = 0;
      if (entry.isDirectory()) {
        sizeBytes = (await walkDirMeasure(full)).logicalBytes;
      } else if (entry.isFile()) {
        const st = await fs.stat(full).catch(() => null);
        sizeBytes = st?.size ?? 0;
      }
      candidates.push({
        relativePath: rel,
        dataClass: kind,
        sizeBytes,
        reason: "Disposable unreferenced cache entry eligible for eviction.",
      });
    }
  }

  return {
    candidates,
    preserved,
    reclaimableBytes: candidates.reduce((s, c) => s + c.sizeBytes, 0),
  };
}
