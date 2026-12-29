import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { OrbitIndexStore } from "@orbit/indexer";
import {
  assessProjectPathProtection,
  disableSchedule,
  getActiveMaintenancePolicy,
  getScheduleStatus,
  isCriticalSystemOrUserRoot,
  previewScheduledMaintenance,
  protectProjectOrPath,
  saveMaintenancePolicy,
  unprotectProjectOrPath,
} from "../src/index.js";

const tempDirs: string[] = [];
const prevDataDir = process.env.ORBIT_DATA_DIR;
const prevQDir = process.env.ORBIT_QUARANTINE_DIR;

async function setupIsolatedEnv() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "orbit-policies-test-"));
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

describe("@orbit/policies protection, policy, and scheduling safety", () => {
  it("refuses OS roots, user home, Orbit AppData, and quarantine roots unconditionally", async () => {
    const { dataDir, qDir, store } = await setupIsolatedEnv();
    try {
      expect(isCriticalSystemOrUserRoot(path.parse(os.tmpdir()).root)).not.toBeNull();
      expect(isCriticalSystemOrUserRoot(os.homedir())).not.toBeNull();
      expect(isCriticalSystemOrUserRoot(dataDir)).not.toBeNull();
      expect(isCriticalSystemOrUserRoot(qDir)).not.toBeNull();
      if (process.platform === "win32") {
        expect(isCriticalSystemOrUserRoot(process.env.SystemRoot ?? "C:\\Windows")).not.toBeNull();
      } else {
        expect(isCriticalSystemOrUserRoot("/etc")).not.toBeNull();
      }
    } finally {
      await store.close();
    }
  });

  it("protects project src/manifests/env/git/databases without misclassifying node_modules/<pkg>/src", async () => {
    const { root, store } = await setupIsolatedEnv();
    const projRoot = path.join(root, "app-one");
    await fs.mkdir(path.join(projRoot, "src"), { recursive: true });
    await fs.mkdir(path.join(projRoot, "node_modules", "lodash", "src"), { recursive: true });
    await fs.writeFile(path.join(projRoot, "package.json"), JSON.stringify({ name: "app-one" }));
    await fs.writeFile(path.join(projRoot, "pnpm-lock.yaml"), "");
    await fs.writeFile(path.join(projRoot, ".env.local"), "SECRET=1");

    try {
      expect(
        assessProjectPathProtection({
          projectRootPath: projRoot,
          relativePath: "src",
          targetPath: path.join(projRoot, "src"),
          protections: [],
        }).protected,
      ).toBe(true);

      expect(
        assessProjectPathProtection({
          projectRootPath: projRoot,
          relativePath: "package.json",
          targetPath: path.join(projRoot, "package.json"),
          protections: [],
        }).protected,
      ).toBe(true);

      expect(
        assessProjectPathProtection({
          projectRootPath: projRoot,
          relativePath: ".env.local",
          targetPath: path.join(projRoot, ".env.local"),
          protections: [],
        }).protected,
      ).toBe(true);

      expect(
        assessProjectPathProtection({
          projectRootPath: projRoot,
          relativePath: "data/local.sqlite",
          targetPath: path.join(projRoot, "data", "local.sqlite"),
          protections: [],
        }).protected,
      ).toBe(true);

      // Installed third-party package source inside node_modules is scoped under node_modules
      expect(
        assessProjectPathProtection({
          projectRootPath: projRoot,
          relativePath: "node_modules/lodash/src",
          targetPath: path.join(projRoot, "node_modules", "lodash", "src"),
          protections: [],
        }).protected,
      ).toBe(false);

      // User project protection rules cover dependencies & full-project cleanly
      const rec = await protectProjectOrPath(store, {
        targetPath: projRoot,
        scope: "dependencies",
        reason: "Pin dependencies",
      });
      expect(rec.scope).toBe("dependencies");

      const protectedRules = store.phase3.listProtections();
      expect(
        assessProjectPathProtection({
          projectRootPath: projRoot,
          relativePath: "node_modules",
          targetPath: path.join(projRoot, "node_modules"),
          protections: protectedRules,
        }).protected,
      ).toBe(true);

      const removed = await unprotectProjectOrPath(store, projRoot);
      expect(removed.removedCount).toBe(1);
    } finally {
      await store.close();
    }
  });

  it("maintains safe default policies and keeps optional scheduling disabled by default", async () => {
    const { store } = await setupIsolatedEnv();
    try {
      const def = getActiveMaintenancePolicy(store);
      expect(def.defaultStrategy).toBe("same-volume-quarantine");
      expect(def.quarantineRetentionDays).toBe(14);
      expect(def.inactivityMinDays).toBe(60);
      expect(def.requireLockfileForDependencyCleanup).toBe(true);
      expect(def.scheduleEnabled).toBe(false);
      expect(def.scheduleInterval).toBe("disabled");

      const status = getScheduleStatus(store);
      expect(status.enabled).toBe(false);
      expect(status.mode).toBe("read-only-recommendations-only");

      const preview = previewScheduledMaintenance(store);
      expect(preview.actions.length).toBeGreaterThanOrEqual(2);

      const updated = await saveMaintenancePolicy(store, { quarantineRetentionDays: 30 });
      expect(updated.quarantineRetentionDays).toBe(30);

      const disabled = await disableSchedule(store);
      expect(disabled.scheduleEnabled).toBe(false);
    } finally {
      await store.close();
    }
  });
});
