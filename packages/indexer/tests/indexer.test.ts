import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  ORBIT_PHASE2_REPORT_SCHEMA_VERSION,
  ORBIT_REPORT_SCHEMA_VERSION,
  type OrbitAnalysisBundle,
} from "@orbit/types";
import {
  OrbitIndexStore,
  buildContentHashCacheKey,
  compareStorageSnapshots,
} from "../src/index.js";

const tempDirs: string[] = [];

async function makeTempDir(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "orbit-indexer-p2-"));
  tempDirs.push(dir);
  return dir;
}

function makeDummyBundle(
  rootPath: string,
  depBytes: string,
  cacheBytes: string,
): OrbitAnalysisBundle {
  return {
    schemaVersion: ORBIT_PHASE2_REPORT_SCHEMA_VERSION,
    phase1SchemaVersion: ORBIT_REPORT_SCHEMA_VERSION,
    generatedAt: new Date().toISOString(),
    rootPath,
    mode: "standard",
    redactedPaths: false,
    methodology: ["test"],
    projects: [
      {
        id: "proj-1",
        name: "proj-1",
        path: path.join(rootPath, "proj-1"),
        canonicalPath: path.join(rootPath, "proj-1"),
        projectType: "application",
        status: "active",
        frameworks: ["Next.js"],
        packageManager: "pnpm",
        declaredPackageManager: null,
        lockfilePaths: [],
        dependencyCount: 2,
        devDependencyCount: 0,
        nodeEngines: null,
        hasNodeModules: true,
        logicalDependencyBytes: Number(depBytes),
        logicalCacheBytes: Number(cacheBytes),
        logicalBuildBytes: 0,
        physicalSizeBytes: null,
        physicalSizeStatus: "unavailable",
        physicalSizeNote: null,
        directories: [],
        lastModifiedAt: new Date().toISOString(),
        hasGitRepository: true,
        workspaceMembership: {
          isWorkspaceRoot: false,
          isWorkspaceMember: false,
          rootProjectId: null,
          rootPath: null,
          workspacePatterns: [],
        },
        scannedAt: new Date().toISOString(),
        scanCompleteness: "complete",
        warnings: [],
      },
    ],
    storageReport: {
      schemaVersion: ORBIT_REPORT_SCHEMA_VERSION,
      rootPath,
      generatedAt: new Date().toISOString(),
      totalProjects: 1,
      activeProjects: 1,
      missingDependencyProjects: 0,
      logicalTotalBytes: Number(depBytes) + Number(cacheBytes),
      logicalDependencyBytes: Number(depBytes),
      logicalCacheBytes: Number(cacheBytes),
      logicalBuildBytes: 0,
      uniqueContentEstimateBytes: Number(depBytes),
      allocatedPhysicalBytes: null,
      potentiallyReclaimableBytes: Number(cacheBytes),
      confirmedRecoveredBytes: 0,
      sharedFileCount: 0,
      deduplicatedIdentityCount: 0,
      physicalMeasurementStatus: "unavailable",
      limitations: [],
    },
    measurements: {
      logicalStorage: {
        bytes: String(Number(depBytes) + Number(cacheBytes)),
        quality: "exact",
        method: "test",
        limitations: [],
      },
      uniqueIdentityStorage: {
        bytes: depBytes,
        quality: "filesystem-reported",
        method: "test",
        limitations: [],
      },
      allocatedStorage: { bytes: null, quality: "unavailable", method: "test", limitations: [] },
      sharedIdentityStorage: { bytes: "0", quality: "exact", method: "test", limitations: [] },
      duplicateContentStorage: { bytes: "0", quality: "exact", method: "test", limitations: [] },
      estimatedOptimizationOpportunity: {
        bytes: cacheBytes,
        quality: "estimated",
        method: "test",
        limitations: [],
      },
      confirmedRecoveredStorage: { bytes: "0", quality: "exact", method: "test", limitations: [] },
    },
    identitySummary: {
      uniqueIdentityCount: 1,
      hardLinkedIdentityCount: 0,
      observedHardLinkEntries: 0,
      sharedAcrossProjectsCount: 0,
      sharedLogicalBytes: "0",
      possibleExternalReferenceCount: 0,
      unsupportedIdentityCount: 0,
    },
    duplicates: {
      mode: "standard",
      minFileBytes: "1024",
      candidatesEnumerated: 0,
      zeroLengthSkipped: 0,
      hardLinkedIdentitiesDeduplicated: 0,
      sizeCandidateGroups: 0,
      filesHashed: 0,
      filesByteVerified: 0,
      unstableFilesSkipped: 0,
      groups: [],
      totalDuplicateLogicalBytes: "0",
      warnings: [],
    },
    packages: {
      totalPackageInstances: 0,
      distinctPackageNames: 0,
      duplicateVersionGroups: [],
      multiVersionPackages: [],
      unsupportedLayouts: [],
      totalRedundantPackageLogicalBytes: "0",
    },
    stores: [],
    inactivity: [],
    recommendations: [],
    incrementalStats: {
      mode: "incremental",
      filesObserved: 10,
      filesNewlyIndexed: 1,
      filesChanged: 0,
      filesReusedFromIndex: 0,
      filesRequiringHashing: 1,
      filesVerified: 0,
      entriesSkipped: 0,
      indexHits: 0,
      indexMisses: 1,
      elapsedMs: 10,
    },
    history: [],
    diagnostics: [],
  };
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const d = tempDirs.pop();
    if (d) await fs.rm(d, { recursive: true, force: true });
  }
});

describe("Phase 02 SQLite Index & History Engine", () => {
  it("persists snapshots, validates incremental cache hits/misses, and compares snapshot deltas", async () => {
    const root = await makeTempDir();
    const dbPath = path.join(root, "index.db");
    const store = await OrbitIndexStore.open(dbPath);
    try {
      const cacheKey = buildContentHashCacheKey({ volumeId: "1", fileId: "99", path: "/a.js" });
      await store.persistAnalysis({
        bundle: makeDummyBundle(root, "10000", "2000"),
        scope: "full-root",
        configFingerprint: "cfg1",
        identities: [],
        installedPackages: [],
        declaredReferences: [],
        newlyHashedFiles: [
          {
            cacheKey,
            volumeId: "1",
            fileId: "99",
            path: "/a.js",
            logicalBytes: "4096",
            mtimeMs: "1700000000000",
            ctimeMs: "1700000000000",
            sha256: "abc123",
            verifiedAt: new Date().toISOString(),
          },
        ],
      });

      expect(
        store.lookupCachedHash({
          volumeId: "1",
          fileId: "99",
          path: "/a.js",
          logicalBytes: 4096n,
          mtimeMs: "1700000000000",
        }),
      ).toBe("abc123");

      // Changed size must miss cache
      expect(
        store.lookupCachedHash({
          volumeId: "1",
          fileId: "99",
          path: "/a.js",
          logicalBytes: 4097n,
          mtimeMs: "1700000000000",
        }),
      ).toBeNull();

      await store.persistAnalysis({
        bundle: makeDummyBundle(root, "15000", "1500"),
        scope: "full-root",
        configFingerprint: "cfg1",
        identities: [],
        installedPackages: [],
        declaredReferences: [],
      });

      const snaps = store.listSnapshots(root);
      expect(snaps).toHaveLength(2);
      const cmp = store.compareSnapshots(snaps[1]!.snapshotId, snaps[0]!.snapshotId);
      expect(cmp.compatible).toBe(true);
      expect(cmp.dependencyDeltaBytes).toBe("+5000");
      expect(cmp.cacheDeltaBytes).toBe("-500");

      const stats = await store.getStats();
      expect(stats.storageSnapshotsCount).toBe(2);
      expect(stats.contentHashesCount).toBe(1);
    } finally {
      await store.close();
    }
  });

  it("refuses corrupted SQLite files loudly without silent deletion and supports sql.js fallback", async () => {
    const root = await makeTempDir();
    const corruptDb = path.join(root, "corrupt.db");
    await fs.writeFile(corruptDb, "NOT_A_VALID_SQLITE_HEADER_00000");

    await expect(OrbitIndexStore.open(corruptDb)).rejects.toThrow(/rebuild|corrupted|invalid/i);
    // Preserve corrupted file rather than deleting
    expect(await fs.readFile(corruptDb, "utf8")).toBe("NOT_A_VALID_SQLITE_HEADER_00000");

    const jsDb = path.join(root, "wasm.db");
    const storeJs = await OrbitIndexStore.open(jsDb, { preferredDriver: "sql.js" });
    try {
      const health = await storeJs.getHealth();
      expect(health.driver).toBe("sql.js");
      expect(health.healthy).toBe(true);
      const snapCmp = compareStorageSnapshots(
        {
          snapshotId: "s1",
          rootPath: root,
          scope: "full-root",
          createdAt: "2026-01-01T00:00:00.000Z",
          mode: "standard",
          completeness: "complete",
          configFingerprint: "a",
          projectCount: 1,
          packageCount: 1,
          logicalDependencyBytes: "100",
          logicalCacheBytes: "0",
          logicalBuildBytes: "0",
          uniqueIdentityBytes: "100",
          allocatedBytes: null,
          duplicateLogicalBytes: "0",
        },
        {
          snapshotId: "s2",
          rootPath: root,
          scope: "partial-sub",
          createdAt: "2026-01-02T00:00:00.000Z",
          mode: "standard",
          completeness: "partial",
          configFingerprint: "a",
          projectCount: 1,
          packageCount: 1,
          logicalDependencyBytes: "200",
          logicalCacheBytes: "0",
          logicalBuildBytes: "0",
          uniqueIdentityBytes: "200",
          allocatedBytes: null,
          duplicateLogicalBytes: "0",
        },
      );
      expect(snapCmp.compatible).toBe(false);
      expect(snapCmp.incompatibilities.length).toBeGreaterThanOrEqual(2);
    } finally {
      await storeJs.close();
    }
  });
});
