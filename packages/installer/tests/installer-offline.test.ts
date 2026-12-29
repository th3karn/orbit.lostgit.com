import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { OrbitIndexStore } from "@orbit/indexer";
import { scanProjects } from "@orbit/scanner";
import {
  assessOfflineReadiness,
  executeInstallationPlan,
  planProjectInstallation,
  runProjectPackageOperation,
} from "../src/index.js";

const tempDirs: string[] = [];

async function makeTempDir(label: string) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), `orbit-inst-${label}-`));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) await fs.rm(dir, { recursive: true, force: true });
  }
});

describe("@orbit/installer planning, manager preservation, offline check, and security", () => {
  it("preserves npm projects during orbit install and disables scripts/hooks by default", async () => {
    const root = await makeTempDir("preserve");
    const npmProj = path.join(root, "npm-proj");
    await fs.mkdir(npmProj, { recursive: true });
    await fs.writeFile(
      path.join(npmProj, "package.json"),
      JSON.stringify({ name: "npm-proj", scripts: { postinstall: "echo hi" } }),
    );
    await fs.writeFile(
      path.join(npmProj, "package-lock.json"),
      JSON.stringify({ name: "npm-proj", lockfileVersion: 3, packages: {} }),
    );

    const scan = await scanProjects({ root, measureStorage: false });
    const proj = scan.projects[0];
    expect(proj).toBeDefined();
    if (!proj) return;

    const plan = await planProjectInstallation(proj, { dryRun: true });
    expect(plan.backend).toBe("npm");
    expect(plan.strategy).toBe("PRESERVE_EXISTING_MANAGER");
    expect(plan.executable).toBe("npm");
    expect(plan.args).toContain("ci");
    expect(plan.args).toContain("--ignore-scripts");
    expect(plan.scriptsDisabled).toBe(true);

    const dryRes = await executeInstallationPlan(plan);
    expect(dryRes.executed).toBe(false);
    expect(dryRes.success).toBe(true);

    // Reject option-injection in package add
    await expect(
      runProjectPackageOperation({
        project: proj,
        operation: "add",
        packageSpec: "--global-bad",
        dryRun: true,
      }),
    ).rejects.toThrow(/option injection/i);

    const okAdd = await runProjectPackageOperation({
      project: proj,
      operation: "add",
      packageSpec: "express",
      dryRun: true,
    });
    expect(okAdd.executed).toBe(false);
    expect(okAdd.backend).toBe("npm");
    expect(okAdd.commandPreview).toContain("--ignore-scripts");
  });

  it("distinguishes CACHE_PRESENT from OFFLINE_INSTALL_VERIFIED without claiming false offline guarantees", async () => {
    const root = await makeTempDir("offline");
    const storeDir = path.join(root, "empty-store");
    const projDir = path.join(root, "pnpm-proj");
    await fs.mkdir(storeDir, { recursive: true });
    await fs.mkdir(projDir, { recursive: true });
    await fs.writeFile(
      path.join(projDir, "package.json"),
      JSON.stringify({ name: "pnpm-proj", scripts: { postinstall: "node gen.js" } }),
    );
    await fs.writeFile(path.join(projDir, "pnpm-lock.yaml"), "lockfileVersion: '9.0'\n");

    const store = await OrbitIndexStore.open(":memory:");
    try {
      const scan = await scanProjects({ root, measureStorage: false });
      const proj = scan.projects[0];
      expect(proj).toBeDefined();
      if (!proj) return;

      // Uninitialized empty store dir -> MISSING_DEPENDENCIES (pnpm v11 subdir does not exist yet)
      const missingCheck = await assessOfflineReadiness(proj, {
        store,
        explicitStoreDir: storeDir,
      });
      expect(missingCheck.state).toBe("MISSING_DEPENDENCIES");
      expect(missingCheck.state).not.toBe("OFFLINE_INSTALL_VERIFIED");
      expect(missingCheck.hasLifecycleScripts).toBe(true);
      expect(missingCheck.warnings.some((w) => w.includes("lifecycle scripts"))).toBe(true);

      // Once effective versioned store path exists -> CACHE_PRESENT (still NOT OFFLINE_INSTALL_VERIFIED!)
      if (missingCheck.storePath) {
        await fs.mkdir(missingCheck.storePath, { recursive: true });
      }
      const cacheCheck = await assessOfflineReadiness(proj, { store, explicitStoreDir: storeDir });
      expect(cacheCheck.state).toBe("CACHE_PRESENT");
      expect(cacheCheck.state).not.toBe("OFFLINE_INSTALL_VERIFIED");
    } finally {
      await store.close();
    }
  });
});
