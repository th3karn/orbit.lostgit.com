import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { ORBIT_STORAGE_TARGETS } from "@orbit/config";
import {
  FileIdentityTracker,
  StorageMeasurementSession,
  buildSevenMeasurementsReport,
  buildStorageReport,
  inspectPackageStoreDirectory,
  measureDirectoryUsage,
  recognizePackageStorePath,
} from "../src/index.js";

const tempDirs: string[] = [];

async function makeTempDir(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "orbit-storage-p2-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const d = tempDirs.pop();
    if (d) await fs.rm(d, { recursive: true, force: true });
  }
});

describe("Phase 02 Storage Accuracy & Identity Tracking", () => {
  it("deduplicates hard-linked identities across projects and flags possible external links", async () => {
    const root = await makeTempDir();
    const externalBlob = path.join(root, "global-store-blob.js");
    await fs.writeFile(externalBlob, Buffer.alloc(16_384, 0x61));

    const nmA = path.join(root, "workspace", "proj-a", "node_modules");
    const nmB = path.join(root, "workspace", "proj-b", "node_modules");
    await fs.mkdir(nmA, { recursive: true });
    await fs.mkdir(nmB, { recursive: true });

    await fs.link(externalBlob, path.join(nmA, "index.js"));
    await fs.link(externalBlob, path.join(nmB, "index.js"));

    const session = new StorageMeasurementSession();
    const spec = ORBIT_STORAGE_TARGETS.find((s) => s.name === "node_modules")!;
    const usageA = await measureDirectoryUsage(nmA, spec, { session, projectId: "proj-a" });
    const usageB = await measureDirectoryUsage(nmB, spec, { session, projectId: "proj-b" });

    expect(usageA.logicalBytes).toBe(16_384);
    expect(usageB.logicalBytes).toBe(16_384);

    const summary = session.tracker.getSummary();
    expect(summary.uniqueIdentityCount).toBe(1);
    expect(summary.hardLinkedIdentityCount).toBe(1);
    expect(summary.observedHardLinkEntries).toBe(2);
    expect(summary.sharedAcrossProjectsCount).toBe(1);
    // global-store-blob outside scanned workspace gives nlink=3 while observed=2 -> external possible
    expect(summary.possibleExternalReferenceCount).toBe(1);
    expect(session.tracker.computeUniqueLogicalBytes()).toBe(16_384n);

    const tracked = session.tracker.getTrackedIdentities();
    expect(tracked[0]?.externalReferencesPossible).toBe(true);

    const fakeReport = buildStorageReport(path.join(root, "workspace"), [], session, true);
    const seven = buildSevenMeasurementsReport({
      storageReport: fakeReport,
      identitySummary: summary,
      duplicatesReport: null,
      uniqueBytes: session.tracker.computeUniqueLogicalBytes(),
      allocatedBytes: session.tracker.computeAllocatedBytes().total,
      estimatedOptimizationBytes: 0n,
    });
    expect(seven.confirmedRecoveredStorage.bytes).toBeNull();
    expect(seven.confirmedRecoveredStorage.quality).toBe("unavailable");
    expect(seven.sharedIdentityStorage.bytes).toBe("16384");
    expect(seven.uniqueIdentityStorage.bytes).toBe("16384");
  });

  it("recognizes and measures pnpm virtual and CAS package stores read-only", async () => {
    const root = await makeTempDir();
    const pnpmStore = path.join(root, ".pnpm-store");
    await fs.mkdir(path.join(pnpmStore, "v10", "files"), { recursive: true });
    await fs.writeFile(path.join(pnpmStore, "v10", "files", "pkg.bin"), Buffer.alloc(4096));

    expect(recognizePackageStorePath(pnpmStore)?.storeType).toBe("pnpm-cas-store");
    const info = await inspectPackageStoreDirectory(pnpmStore);
    expect(info?.storeType).toBe("pnpm-cas-store");
    expect(info?.logicalBytes).toBe("4096");
    expect(info?.fileCount).toBe(1);

    const tracker = new FileIdentityTracker();
    tracker.recordObservation({
      volumeId: "1",
      fileId: null,
      filePath: "x",
      logicalBytes: 100n,
      allocatedBytes: null,
      reportedNlink: 1n,
      projectId: "p1",
      category: "dependencies",
    });
    expect(tracker.getSummary().unsupportedIdentityCount).toBe(1);
  });
});
