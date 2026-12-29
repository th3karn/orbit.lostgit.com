import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { ORBIT_STORAGE_TARGETS } from "@orbit/config";
import {
  StorageMeasurementSession,
  buildStorageReport,
  describeFutureDuplicateStrategy,
  formatBytes,
  formatNullableBytes,
  measureDirectoryUsage,
  measureProjectStorage,
} from "@orbit/storage";
import { serializeOrbitJson, type Project } from "@orbit/types";

const tempDirs: string[] = [];

async function makeTempDir(prefix = "orbit-storage-test-"): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      await fs.rm(dir, { recursive: true, force: true });
    }
  }
});

describe("formatBytes and BigInt serialization", () => {
  it("formats B, KiB, MiB, GiB, TiB, and PiB cleanly including BigInt inputs", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(1024)).toBe("1.00 KiB");
    expect(formatBytes(1024 * 1024)).toBe("1.00 MiB");
    expect(formatBytes(1024 ** 3)).toBe("1.00 GiB");
    expect(formatBytes(2.5 * 1024 ** 4)).toBe("2.50 TiB");
    expect(formatBytes(1024n ** 5n)).toBe("1.00 PiB");
    expect(formatBytes(512n)).toBe("512 B");
    expect(formatBytes(-2048)).toBe("-2.00 KiB");
    expect(formatBytes(1536, { unit: "KiB", decimals: 1, space: false })).toBe("1.5KiB");
    expect(formatBytes(Number.NaN)).toBe("Unavailable");
  });

  it("formats nullable bytes and serializes BigInt values safely in JSON", () => {
    expect(formatNullableBytes(null)).toBe("Unavailable");
    expect(formatNullableBytes(undefined, {}, "—")).toBe("—");
    expect(formatNullableBytes(4096)).toBe("4.00 KiB");

    const serialized = serializeOrbitJson({ small: 123n, huge: 999999999999999999999n });
    expect(JSON.parse(serialized)).toEqual({
      small: 123,
      huge: "999999999999999999999",
    });
  });
});

describe("storage measurement, cross-device isolation, and hard-link deduplication", () => {
  it("handles empty files and empty generated directories accurately", async () => {
    const root = await makeTempDir();
    const emptyNm = path.join(root, "node_modules");
    await fs.mkdir(emptyNm, { recursive: true });
    await fs.writeFile(path.join(emptyNm, "empty.txt"), "");

    const measured = await measureProjectStorage(root);
    expect(measured.hasNodeModules).toBe(true);
    expect(measured.logicalDependencyBytes).toBe(0);
    expect(measured.directories[0]?.fileCount).toBe(1);
  });

  it("keeps identical inode numbers separated across different device IDs", () => {
    const session = new StorageMeasurementSession();
    const first = session.recordIdentity("100:42", 1000n, null, 1n);
    const secondDifferentDevice = session.recordIdentity("200:42", 1000n, null, 1n);
    const thirdSameDevice = session.recordIdentity("100:42", 1000n, null, 2n);

    expect(first.isFirstGlobalOccurrence).toBe(true);
    expect(secondDifferentDevice.isFirstGlobalOccurrence).toBe(true);
    expect(thirdSameDevice.isFirstGlobalOccurrence).toBe(false);
    expect(session.seenIdentities.size).toBe(2);
  });

  it("deduplicates hard-linked files across projects and tracks reclaimable bounds", async () => {
    const root = await makeTempDir();
    const storeFile = path.join(root, "store-blob.bin");
    const payload = Buffer.alloc(16 * 1024, 0x41);
    await fs.writeFile(storeFile, payload);

    const projectA = path.join(root, "project-a");
    const projectB = path.join(root, "project-b");
    await fs.mkdir(path.join(projectA, "node_modules", "pkg"), { recursive: true });
    await fs.mkdir(path.join(projectB, "node_modules", "pkg"), { recursive: true });

    const fileA = path.join(projectA, "node_modules", "pkg", "index.bin");
    const fileB = path.join(projectB, "node_modules", "pkg", "index.bin");
    const uniqueB = path.join(projectB, "node_modules", "pkg", "unique.bin");
    await fs.link(storeFile, fileA);
    await fs.link(storeFile, fileB);
    await fs.writeFile(uniqueB, Buffer.alloc(4096, 0x42));

    const session = new StorageMeasurementSession();
    const usageA = await measureProjectStorage(projectA, { session });
    const usageB = await measureProjectStorage(projectB, { session });

    expect(usageA.logicalDependencyBytes).toBe(16 * 1024);
    expect(usageB.logicalDependencyBytes).toBe(20 * 1024);

    const nmA = usageA.directories.find((d) => d.name === "node_modules");
    const nmB = usageB.directories.find((d) => d.name === "node_modules");
    expect(nmA?.hardLinkedFileCount).toBe(1);
    expect(nmA?.potentiallyReclaimableBytes).toBe(0);
    expect(nmB?.potentiallyReclaimableBytes).toBe(4096);

    const mockProjects: Project[] = [
      {
        id: "p1",
        name: "project-a",
        path: projectA,
        projectType: "application",
        status: "active",
        frameworks: ["Node.js"],
        packageManager: "pnpm",
        declaredPackageManager: null,
        lockfilePaths: [],
        dependencyCount: 1,
        devDependencyCount: 0,
        nodeEngines: null,
        hasNodeModules: true,
        logicalDependencyBytes: usageA.logicalDependencyBytes,
        logicalCacheBytes: usageA.logicalCacheBytes,
        logicalBuildBytes: usageA.logicalBuildBytes,
        physicalSizeBytes: usageA.physicalSizeBytes,
        physicalSizeStatus: usageA.physicalSizeStatus,
        physicalSizeNote: usageA.physicalSizeNote,
        directories: usageA.directories,
        lastModifiedAt: null,
        hasGitRepository: false,
        workspaceMembership: {
          isWorkspaceRoot: false,
          isWorkspaceMember: false,
          rootProjectId: null,
          rootPath: null,
          workspacePatterns: [],
        },
        scannedAt: new Date().toISOString(),
        warnings: [],
      },
      {
        id: "p2",
        name: "project-b",
        path: projectB,
        projectType: "application",
        status: "active",
        frameworks: ["Node.js"],
        packageManager: "pnpm",
        declaredPackageManager: null,
        lockfilePaths: [],
        dependencyCount: 1,
        devDependencyCount: 0,
        nodeEngines: null,
        hasNodeModules: true,
        logicalDependencyBytes: usageB.logicalDependencyBytes,
        logicalCacheBytes: usageB.logicalCacheBytes,
        logicalBuildBytes: usageB.logicalBuildBytes,
        physicalSizeBytes: usageB.physicalSizeBytes,
        physicalSizeStatus: usageB.physicalSizeStatus,
        physicalSizeNote: usageB.physicalSizeNote,
        directories: usageB.directories,
        lastModifiedAt: null,
        hasGitRepository: false,
        workspaceMembership: {
          isWorkspaceRoot: false,
          isWorkspaceMember: false,
          rootProjectId: null,
          rootPath: null,
          workspacePatterns: [],
        },
        scannedAt: new Date().toISOString(),
        warnings: [],
      },
    ];

    const report = buildStorageReport(root, mockProjects, session, true);
    expect(report.logicalDependencyBytes).toBe(36 * 1024);
    expect(report.uniqueContentEstimateBytes).toBe(20 * 1024);
    expect(report.deduplicatedIdentityCount).toBe(1);
    expect(report.sharedFileCount).toBe(1);
  });

  it("avoids double counting identical directory paths and keeps Phase 01 duplicate strategy disabled", async () => {
    const root = await makeTempDir();
    const nmDir = path.join(root, "node_modules");
    await fs.mkdir(nmDir, { recursive: true });
    await fs.writeFile(path.join(nmDir, "a.js"), Buffer.alloc(2048, 0x61));

    const spec = ORBIT_STORAGE_TARGETS[0];
    if (!spec) throw new Error("Missing node_modules storage spec");

    const session = new StorageMeasurementSession();
    const usage = await measureDirectoryUsage(nmDir, spec, { session });

    const duplicateProjects: Project[] = [
      {
        id: "dup1",
        name: "root",
        path: root,
        projectType: "monorepo-root",
        status: "active",
        frameworks: ["Node.js"],
        packageManager: "pnpm",
        declaredPackageManager: null,
        lockfilePaths: [],
        dependencyCount: 0,
        devDependencyCount: 0,
        nodeEngines: null,
        hasNodeModules: true,
        logicalDependencyBytes: usage.logicalBytes,
        logicalCacheBytes: 0,
        logicalBuildBytes: 0,
        physicalSizeBytes: null,
        physicalSizeStatus: "unavailable",
        physicalSizeNote: null,
        directories: [usage],
        lastModifiedAt: null,
        hasGitRepository: false,
        workspaceMembership: {
          isWorkspaceRoot: true,
          isWorkspaceMember: false,
          rootProjectId: null,
          rootPath: null,
          workspacePatterns: [],
        },
        scannedAt: new Date().toISOString(),
        warnings: [],
      },
      {
        id: "dup2",
        name: "alias",
        path: root,
        projectType: "workspace-package",
        status: "active",
        frameworks: ["Node.js"],
        packageManager: "pnpm",
        declaredPackageManager: null,
        lockfilePaths: [],
        dependencyCount: 0,
        devDependencyCount: 0,
        nodeEngines: null,
        hasNodeModules: true,
        logicalDependencyBytes: usage.logicalBytes,
        logicalCacheBytes: 0,
        logicalBuildBytes: 0,
        physicalSizeBytes: null,
        physicalSizeStatus: "unavailable",
        physicalSizeNote: null,
        directories: [usage],
        lastModifiedAt: null,
        hasGitRepository: false,
        workspaceMembership: {
          isWorkspaceRoot: false,
          isWorkspaceMember: true,
          rootProjectId: "dup1",
          rootPath: root,
          workspacePatterns: [],
        },
        scannedAt: new Date().toISOString(),
        warnings: [],
      },
    ];

    const report = buildStorageReport(root, duplicateProjects, session, true);
    expect(report.logicalDependencyBytes).toBe(2048);

    const strategy = describeFutureDuplicateStrategy();
    expect(strategy.executionEnabledInPhaseOne).toBe(false);
    expect(strategy.stagedStrategy.length).toBe(8);
  });
});
