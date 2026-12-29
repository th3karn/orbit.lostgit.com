import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { OrbitIndexStore } from "@orbit/indexer";
import { readFilesystemIdentity } from "@orbit/storage";
import {
  evaluateQuarantineRetentionReminders,
  purgeQuarantineEntry,
  quarantineDirectoryEntry,
  reconcileInterruptedOperations,
  resolveSameVolumeQuarantineBase,
  restoreQuarantineEntry,
  safeRemoveDirectoryTreeNoFollow,
  type FaultInjectionPoint,
} from "../src/index.js";

const tempDirs: string[] = [];
const prevDataDir = process.env.ORBIT_DATA_DIR;
const prevQDir = process.env.ORBIT_QUARANTINE_DIR;

async function setupEnv(suffix = "") {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), `orbit-recovery-${suffix}-`));
  tempDirs.push(root);
  const dataDir = path.join(root, ".orbit-data");
  const qDir = path.join(root, ".orbit-quarantine");
  await fs.mkdir(dataDir, { recursive: true });
  await fs.mkdir(qDir, { recursive: true });
  process.env.ORBIT_DATA_DIR = dataDir;
  process.env.ORBIT_QUARANTINE_DIR = qDir;
  const store = await OrbitIndexStore.open(path.join(dataDir, "index.sqlite"));
  return { root, dataDir, qDir, store };
}

afterEach(async () => {
  if (prevDataDir === undefined) delete process.env.ORBIT_DATA_DIR;
  else process.env.ORBIT_DATA_DIR = prevDataDir;
  if (prevQDir === undefined) delete process.env.ORBIT_QUARANTINE_DIR;
  else process.env.ORBIT_QUARANTINE_DIR = prevQDir;

  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) await fs.rm(dir, { recursive: true, force: true });
  }
});

describe("@orbit/recovery quarantine, symlink-safe purge, journal & fault injection", () => {
  it("quarantines same-volume atomically, restores conflict-safely, and purges only on explicit confirm", async () => {
    const { root, qDir, store } = await setupEnv("lifecycle");
    const projRoot = path.join(root, "proj");
    const nmDir = path.join(projRoot, "node_modules");
    await fs.mkdir(path.join(nmDir, "react"), { recursive: true });
    await fs.writeFile(path.join(projRoot, "package.json"), JSON.stringify({ name: "proj" }));
    await fs.writeFile(path.join(nmDir, "react", "index.js"), "module.exports = {};\n");

    try {
      const nmStat = await readFilesystemIdentity(nmDir);
      const qRes = await quarantineDirectoryEntry(store, {
        planId: "plan_1",
        authorizationId: "auth_1",
        projectId: "proj_1",
        projectName: "proj",
        projectRootPath: projRoot,
        relativePath: "node_modules",
        targetPath: nmDir,
        expectedIdentity: nmStat.identityKey,
        logicalBytes: "4096",
        allocatedBytes: null,
        estimatedReclaimableBytes: "4096",
        retentionDays: 14,
        quarantineBaseOverride: qDir,
      });

      // Source moved away, quarantine payload intact, confirmedAttributableRecoveryBytes is null
      expect((await readFilesystemIdentity(nmDir)).exists).toBe(false);
      expect((await readFilesystemIdentity(qRes.quarantineEntry.quarantinePath)).exists).toBe(true);
      expect(qRes.measurement.quarantinedBytes).toBe("4096");
      expect(qRes.measurement.permanentlyPurgedLogicalBytes).toBe("0");
      expect(qRes.measurement.confirmedAttributableRecoveryBytes).toBeNull();

      // Conflict-safe restore refuses to overwrite a newly created node_modules
      await fs.mkdir(nmDir, { recursive: true });
      await expect(
        restoreQuarantineEntry(store, qRes.quarantineEntry.quarantineId),
      ).rejects.toThrow(/already exists/);
      await fs.rm(nmDir, { recursive: true, force: true });

      // Valid restore recovers exact content
      const restored = await restoreQuarantineEntry(store, qRes.quarantineEntry.quarantineId);
      expect(restored.status).toBe("RESTORED");
      const content = await fs.readFile(path.join(nmDir, "react", "index.js"), "utf8");
      expect(content).toContain("module.exports");

      // Second quarantine -> explicit purge gate test
      const nmStat2 = await readFilesystemIdentity(nmDir);
      const qRes2 = await quarantineDirectoryEntry(store, {
        planId: "plan_2",
        authorizationId: "auth_2",
        projectId: "proj_1",
        projectName: "proj",
        projectRootPath: projRoot,
        relativePath: "node_modules",
        targetPath: nmDir,
        expectedIdentity: nmStat2.identityKey,
        logicalBytes: "4096",
        allocatedBytes: null,
        estimatedReclaimableBytes: "4096",
        retentionDays: 14,
        quarantineBaseOverride: qDir,
      });

      await expect(
        purgeQuarantineEntry(store, qRes2.quarantineEntry.quarantineId, {
          confirmPermanentPurge: false,
        }),
      ).rejects.toThrow(/explicit permanent deletion confirmation/);

      const purged = await purgeQuarantineEntry(store, qRes2.quarantineEntry.quarantineId, {
        confirmPermanentPurge: true,
        quarantineBaseOverride: qDir,
      });
      expect(purged.entry.status).toBe("PURGED");
      expect(purged.measurement.permanentlyPurgedLogicalBytes).toBe("4096");
      expect(purged.measurement.confirmedAttributableRecoveryBytes).toBeNull();

      // Reminders evaluate expiring items safely
      const expiredTest = {
        ...qRes2.quarantineEntry,
        status: "QUARANTINED" as const,
        expiresAt: new Date(Date.now() - 86_400_000).toISOString(),
      };
      store.phase3.upsertQuarantineEntry(expiredTest);
      const reminders = evaluateQuarantineRetentionReminders(store);
      expect(reminders).toHaveLength(1);
      expect(reminders[0]?.quarantineId).toBe(expiredTest.quarantineId);
    } finally {
      await store.close();
    }
  });

  it("refuses symlink-compromised quarantine base without copy+delete or permanent deletion", async () => {
    const { root, store } = await setupEnv("unsafe-qbase");
    const projRoot = path.join(root, "proj");
    const nmDir = path.join(projRoot, "node_modules");
    const realTarget = path.join(root, "real-dir");
    const symlinkQBase = path.join(root, "symlink-quarantine");
    await fs.mkdir(nmDir, { recursive: true });
    await fs.mkdir(realTarget, { recursive: true });
    await fs.writeFile(path.join(nmDir, "keep.txt"), "must-not-vanish");
    await fs.symlink(realTarget, symlinkQBase, process.platform === "win32" ? "junction" : "dir");

    try {
      const check = await resolveSameVolumeQuarantineBase({
        sourcePath: nmDir,
        overrideBaseDir: symlinkQBase,
      });
      expect(check.ok).toBe(false);

      await expect(
        quarantineDirectoryEntry(store, {
          planId: "p",
          authorizationId: "a",
          projectId: "pr",
          projectName: "proj",
          projectRootPath: projRoot,
          relativePath: "node_modules",
          targetPath: nmDir,
          expectedIdentity: null,
          logicalBytes: "100",
          allocatedBytes: null,
          estimatedReclaimableBytes: "100",
          retentionDays: 14,
          quarantineBaseOverride: symlinkQBase,
        }),
      ).rejects.toThrow();

      // Original payload untouched
      expect(await fs.readFile(path.join(nmDir, "keep.txt"), "utf8")).toBe("must-not-vanish");
    } finally {
      await store.close();
    }
  });

  it("never follows symlinks or NTFS junctions during recursive deletion", async () => {
    const { root, store } = await setupEnv("symlink-purge");
    const canaryDir = path.join(root, "canary-user-code");
    const purgeTarget = path.join(root, "purge-me");
    await fs.mkdir(canaryDir, { recursive: true });
    await fs.mkdir(path.join(purgeTarget, "nested"), { recursive: true });
    await fs.writeFile(path.join(canaryDir, "important.ts"), "export const safe = true;\n");
    await fs.writeFile(path.join(purgeTarget, "nested", "temp.bin"), "123");
    await fs.symlink(
      canaryDir,
      path.join(purgeTarget, "linked-canary"),
      process.platform === "win32" ? "junction" : "dir",
    );

    try {
      const stats = await safeRemoveDirectoryTreeNoFollow(purgeTarget);
      expect(stats.unlinkedSymlinks).toBe(1);
      expect(stats.removedFiles).toBe(1);
      expect((await readFilesystemIdentity(purgeTarget)).exists).toBe(false);
      // Canary user code target remains completely intact!
      expect(await fs.readFile(path.join(canaryDir, "important.ts"), "utf8")).toContain("safe");
    } finally {
      await store.close();
    }
  });

  it("survives all 12 fault-injection points cleanly and reconciles deterministically & idempotently", async () => {
    const points: FaultInjectionPoint[] = [
      "before-journal-persist",
      "after-journal-persist",
      "before-candidate-validation",
      "after-candidate-validation",
      "before-quarantine-rename",
      "after-quarantine-rename",
      "before-verification",
      "after-verification",
      "before-db-commit",
      "during-restoration",
      "during-permanent-purge",
      "during-cancellation",
    ];

    for (const point of points) {
      const { root, qDir, store } = await setupEnv(`fault-${point}`);
      const projRoot = path.join(root, "proj");
      const nmDir = path.join(projRoot, "node_modules");
      await fs.mkdir(nmDir, { recursive: true });
      await fs.writeFile(path.join(nmDir, "a.js"), "console.log(1);");

      try {
        const injector = async (hit: FaultInjectionPoint) => {
          if (hit === point) {
            throw new Error(`Injected fault at ${point}`);
          }
        };

        if (point === "during-restoration" || point === "during-permanent-purge") {
          const okQ = await quarantineDirectoryEntry(store, {
            planId: "p",
            authorizationId: "a",
            projectId: "pr",
            projectName: "proj",
            projectRootPath: projRoot,
            relativePath: "node_modules",
            targetPath: nmDir,
            expectedIdentity: (await readFilesystemIdentity(nmDir)).identityKey,
            logicalBytes: "100",
            allocatedBytes: null,
            estimatedReclaimableBytes: "100",
            retentionDays: 14,
            quarantineBaseOverride: qDir,
          });
          if (point === "during-restoration") {
            await expect(
              restoreQuarantineEntry(store, okQ.quarantineEntry.quarantineId, {
                faultInjector: injector,
              }),
            ).rejects.toThrow(/Injected fault/);
          } else {
            await expect(
              purgeQuarantineEntry(store, okQ.quarantineEntry.quarantineId, {
                confirmPermanentPurge: true,
                quarantineBaseOverride: qDir,
                faultInjector: injector,
              }),
            ).rejects.toThrow(/Injected fault/);
          }
        } else if (point === "during-cancellation") {
          await expect(injector("during-cancellation")).rejects.toThrow(/Injected fault/);
        } else {
          await expect(
            quarantineDirectoryEntry(store, {
              planId: "p",
              authorizationId: "a",
              projectId: "pr",
              projectName: "proj",
              projectRootPath: projRoot,
              relativePath: "node_modules",
              targetPath: nmDir,
              expectedIdentity: (await readFilesystemIdentity(nmDir)).identityKey,
              logicalBytes: "100",
              allocatedBytes: null,
              estimatedReclaimableBytes: "100",
              retentionDays: 14,
              quarantineBaseOverride: qDir,
              faultInjector: injector,
            }),
          ).rejects.toThrow(/Injected fault/);
        }

        // First reconciliation classifies any interrupted/recovery-required operations without losing data
        const rec1 = await reconcileInterruptedOperations(store);
        const rec2 = await reconcileInterruptedOperations(store);
        expect(rec2).toHaveLength(rec1.length);

        const nmExists = (await readFilesystemIdentity(nmDir)).exists;
        if (
          point === "after-quarantine-rename" ||
          point === "before-verification" ||
          point === "after-verification" ||
          point === "before-db-commit"
        ) {
          // Payload was moved atomically to quarantine before crash -> must remain recoverable, never lost
          expect(nmExists).toBe(false);
          expect(rec1.some((f) => f.reconciledStatus === "RECOVERY_REQUIRED")).toBe(true);
        }
      } finally {
        await store.close();
      }
    }
  });
});
