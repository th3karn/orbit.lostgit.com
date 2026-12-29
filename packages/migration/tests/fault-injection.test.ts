import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { OrbitIndexStore } from "@orbit/indexer";
import { protectProjectOrPath } from "@orbit/policies";
import { scanProjects } from "@orbit/scanner";
import {
  createMigrationPlan,
  executeAuthorizedMigration,
  validateMigrationPlanFreshness,
  type MigrationFaultPoint,
} from "../src/index.js";

const tempDirs: string[] = [];
const prevDataDir = process.env.ORBIT_DATA_DIR;
const prevQDir = process.env.ORBIT_QUARANTINE_DIR;
const prevStageDir = process.env.ORBIT_STAGING_DIR;
const prevBackupDir = process.env.ORBIT_MIGRATION_BACKUPS_DIR;

async function setupEnv(label: string) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), `orbit-mig-${label}-`));
  tempDirs.push(root);
  const dataDir = path.join(root, ".orbit-data");
  const qDir = path.join(root, ".orbit-quarantine");
  const stageDir = path.join(root, ".orbit-staging");
  const bakDir = path.join(root, ".orbit-backups");
  await Promise.all([
    fs.mkdir(dataDir, { recursive: true }),
    fs.mkdir(qDir, { recursive: true }),
    fs.mkdir(stageDir, { recursive: true }),
    fs.mkdir(bakDir, { recursive: true }),
  ]);
  process.env.ORBIT_DATA_DIR = dataDir;
  process.env.ORBIT_QUARANTINE_DIR = qDir;
  process.env.ORBIT_STAGING_DIR = stageDir;
  process.env.ORBIT_MIGRATION_BACKUPS_DIR = bakDir;
  const store = await OrbitIndexStore.open(path.join(dataDir, "index.sqlite"));
  return { root, dataDir, qDir, stageDir, bakDir, store };
}

afterEach(async () => {
  const restore = (k: string, v: string | undefined) => {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  };
  restore("ORBIT_DATA_DIR", prevDataDir);
  restore("ORBIT_QUARANTINE_DIR", prevQDir);
  restore("ORBIT_STAGING_DIR", prevStageDir);
  restore("ORBIT_MIGRATION_BACKUPS_DIR", prevBackupDir);

  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) await fs.rm(dir, { recursive: true, force: true });
  }
});

describe("@orbit/migration planning, staleness, protection, and fault guards", () => {
  it("invalidates migration plans on manifest/lockfile/protection edits and rejects wrong confirmation IDs", async () => {
    const { root, stageDir, store } = await setupEnv("guards");
    const projDir = path.join(root, "npm-app");
    await fs.mkdir(projDir, { recursive: true });
    await fs.writeFile(
      path.join(projDir, "package.json"),
      JSON.stringify({ name: "npm-app", version: "1.0.0" }),
    );
    await fs.writeFile(
      path.join(projDir, "package-lock.json"),
      JSON.stringify({ name: "npm-app", lockfileVersion: 3, packages: {} }),
    );

    try {
      const scan = await scanProjects({ root, measureStorage: false });
      const proj = scan.projects[0];
      expect(proj).toBeDefined();
      if (!proj) return;

      const plan = await createMigrationPlan(store, {
        project: proj,
        explicitStoreDir: path.join(root, "store"),
      });

      // Wrong confirm ID refused
      await expect(
        executeAuthorizedMigration(store, {
          plan,
          project: proj,
          confirmPlanId: "wrong_plan_id",
        }),
      ).rejects.toThrow(/Confirmation mismatch/);

      // Unstaged plan refused
      await expect(
        executeAuthorizedMigration(store, {
          plan,
          project: proj,
          confirmPlanId: plan.migrationPlanId,
        }),
      ).rejects.toThrow(/not been staged/);

      // Modifying package.json invalidates plan
      await fs.writeFile(
        path.join(projDir, "package.json"),
        JSON.stringify({ name: "npm-app", version: "1.0.1" }),
      );
      const stale = await validateMigrationPlanFreshness(store, plan, proj);
      expect(stale.valid).toBe(false);
      expect(stale.reason).toContain("package.json");

      // Protected project blocks execution cleanly
      const scan2 = await scanProjects({ root, measureStorage: false });
      const proj2 = scan2.projects[0];
      if (!proj2) return;
      const plan2 = await createMigrationPlan(store, {
        project: proj2,
        explicitStoreDir: path.join(root, "store"),
      });
      const fakeStage = path.join(stageDir, plan2.migrationPlanId);
      await fs.mkdir(fakeStage, { recursive: true });
      await fs.writeFile(path.join(fakeStage, "pnpm-lock.yaml"), "lockfileVersion: '9.0'\n");
      store.phase4.saveMigrationPlan({ ...plan2, status: "STAGED", stagingPath: fakeStage });
      await protectProjectOrPath(store, {
        targetPath: projDir,
        scope: "full-project",
        reason: "Migration block test",
      });

      await expect(
        executeAuthorizedMigration(store, {
          plan: { ...plan2, status: "STAGED", stagingPath: fakeStage },
          project: proj2,
          confirmPlanId: plan2.migrationPlanId,
        }),
      ).rejects.toThrow(/changed/);
    } finally {
      await store.close();
    }
  });

  it("handles injected migration faults cleanly without losing original manifest or lockfile", async () => {
    const faultPoints: MigrationFaultPoint[] = [
      "before-migration-journal",
      "during-config-backup",
      "after-quarantine-original",
      "before-target-lockfile-write",
      "after-target-config-change",
      "during-final-install",
      "before-migration-commit",
    ];

    for (const point of faultPoints) {
      const { root, qDir, stageDir, store } = await setupEnv(`fi-${point}`);
      const projDir = path.join(root, "fi-app");
      await fs.mkdir(path.join(projDir, "node_modules", "keep"), { recursive: true });
      const origPkg = JSON.stringify({ name: "fi-app", version: "1.0.0" });
      const origLock = JSON.stringify({ name: "fi-app", lockfileVersion: 3, packages: {} });
      await fs.writeFile(path.join(projDir, "package.json"), origPkg);
      await fs.writeFile(path.join(projDir, "package-lock.json"), origLock);
      await fs.writeFile(path.join(projDir, "node_modules", "keep", "index.js"), "ok");

      try {
        const scan = await scanProjects({ root, measureStorage: true });
        const proj = scan.projects[0];
        if (!proj) continue;
        const plan = await createMigrationPlan(store, {
          project: proj,
          explicitStoreDir: path.join(root, "store"),
        });
        const fakeStage = path.join(stageDir, plan.migrationPlanId);
        await fs.mkdir(fakeStage, { recursive: true });
        await fs.writeFile(path.join(fakeStage, "pnpm-lock.yaml"), "lockfileVersion: '9.0'\n");
        const stagedPlan = { ...plan, status: "STAGED" as const, stagingPath: fakeStage };
        store.phase4.saveMigrationPlan(stagedPlan);
        await store.flush();

        await expect(
          executeAuthorizedMigration(store, {
            plan: stagedPlan,
            project: proj,
            confirmPlanId: stagedPlan.migrationPlanId,
            quarantineBaseOverride: qDir,
            faultInjector: async (hit) => {
              if (hit === point) throw new Error(`Simulated fault at ${point}`);
            },
          }),
        ).rejects.toThrow(/Simulated fault/);

        // Original package.json and package-lock.json ALWAYS remain intact!
        expect(await fs.readFile(path.join(projDir, "package.json"), "utf8")).toBe(origPkg);
        expect(await fs.readFile(path.join(projDir, "package-lock.json"), "utf8")).toBe(origLock);

        const persisted = store.phase4.listMigrationResults();
        expect(persisted[0]?.status).toBe("FAILED");
      } finally {
        await store.close();
      }
    }
  });
});
