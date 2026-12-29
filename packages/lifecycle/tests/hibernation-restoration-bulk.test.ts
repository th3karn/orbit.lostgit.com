import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { OrbitIndexStore } from "@orbit/indexer";
import { protectProjectOrPath } from "@orbit/policies";
import { scanProjects } from "@orbit/scanner";
import {
  evaluateRestorationReadiness,
  executeBulkOperation,
  executeProjectHibernation,
  isValidLifecycleTransition,
  planBulkOperation,
  planProjectHibernation,
  reconcileProjectLifecycle,
  runOrbitDevWorkflow,
  transitionProjectLifecycle,
  wakeProject,
} from "../src/index.js";

const tempDirs: string[] = [];
const prevDataDir = process.env.ORBIT_DATA_DIR;
const prevQDir = process.env.ORBIT_QUARANTINE_DIR;

async function setupEnv(name: string) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), `orbit-lifecycle-${name}-`));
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

describe("@orbit/lifecycle state machine, hibernation, wake, dev, and bulk workflows", () => {
  it("enforces valid lifecycle transitions and reconciles persisted state safely", async () => {
    const { root, store } = await setupEnv("sm");
    const projDir = path.join(root, "sm-app");
    await fs.mkdir(path.join(projDir, "node_modules"), { recursive: true });
    await fs.writeFile(path.join(projDir, "package.json"), JSON.stringify({ name: "sm-app" }));
    await fs.writeFile(
      path.join(projDir, "package-lock.json"),
      JSON.stringify({ lockfileVersion: 3 }),
    );
    await fs.writeFile(path.join(projDir, "node_modules", "x.js"), "export {};");

    try {
      expect(isValidLifecycleTransition("ACTIVE", "HIBERNATED")).toBe(false);
      expect(isValidLifecycleTransition("ACTIVE", "HIBERNATING")).toBe(true);

      const scan = await scanProjects({ root, measureStorage: true });
      const proj = scan.projects[0];
      expect(proj).toBeDefined();
      if (!proj) return;

      await expect(
        transitionProjectLifecycle(store, {
          projectId: proj.id,
          canonicalPath: proj.path,
          to: "HIBERNATED",
          reason: "Invalid direct skip",
          evidence: [],
        }),
      ).rejects.toThrow(/Invalid project lifecycle state transition/);

      const reconciled = await reconcileProjectLifecycle(store, proj);
      expect(reconciled.state).toBe("ACTIVE");
    } finally {
      await store.close();
    }
  });

  it("hibernates with secret-free manifest, wakes from quarantine & mock locked reinstall, and gates orbit dev", async () => {
    const { root, qDir, store } = await setupEnv("hib-wake");
    const projDir = path.join(root, "next-service");
    await fs.mkdir(path.join(projDir, "src"), { recursive: true });
    await fs.mkdir(path.join(projDir, "node_modules", "next"), { recursive: true });
    await fs.mkdir(path.join(projDir, ".next", "cache"), { recursive: true });
    await fs.writeFile(
      path.join(projDir, "package.json"),
      JSON.stringify({
        name: "next-service",
        scripts: { dev: "next dev" },
        dependencies: { next: "16.0.0" },
      }),
    );
    await fs.writeFile(
      path.join(projDir, "package-lock.json"),
      JSON.stringify({ name: "next-service", lockfileVersion: 3 }),
    );
    await fs.writeFile(path.join(projDir, ".env"), "SECRET_TOKEN=super_secret_should_never_leak\n");
    await fs.writeFile(path.join(projDir, "src", "index.ts"), "console.log('app');\n");
    await fs.writeFile(
      path.join(projDir, "node_modules", "next", "index.js"),
      "module.exports = {};",
    );
    await fs.writeFile(path.join(projDir, ".next", "cache", "c.bin"), Buffer.alloc(1024));

    try {
      const scan = await scanProjects({ root, measureStorage: true });
      const proj = scan.projects[0];
      expect(proj).toBeDefined();
      if (!proj) return;

      const planned = await planProjectHibernation(store, {
        project: proj,
        allWorkspaceProjects: scan.projects,
        mode: "STANDARD",
      });
      expect(planned.plan.candidates.map((c) => c.relativePath).sort()).toEqual([
        ".next/cache",
        "node_modules",
      ]);

      const hibernated = await executeProjectHibernation(store, {
        project: proj,
        plan: planned.plan,
        confirmPlanId: planned.plan.planId,
        quarantineBaseOverride: qDir,
      });
      expect(hibernated.finalState).toBe("HIBERNATED");
      expect(hibernated.manifest.hasEnvFilePresence).toBe(true);
      expect(JSON.stringify(hibernated.manifest)).not.toContain("super_secret_should_never_leak");

      // `.env`, `package.json`, `package-lock.json`, and `src/index.ts` remain untouched
      expect(await fs.readFile(path.join(projDir, ".env"), "utf8")).toContain("super_secret");
      expect(await fs.readFile(path.join(projDir, "src", "index.ts"), "utf8")).toContain(
        "console.log",
      );

      // Readiness points cleanly to quarantine entry
      const rescanAfterSleep = (await scanProjects({ root, measureStorage: true })).projects[0];
      expect(rescanAfterSleep).toBeDefined();
      if (!rescanAfterSleep) return;

      const readiness = await evaluateRestorationReadiness(store, rescanAfterSleep);
      expect(readiness.readiness).toBe("READY_FROM_QUARANTINE");

      // Reinstall verify-only returns DRY_RUN/preview with --ignore-scripts
      const verifyOnly = await wakeProject(store, rescanAfterSleep, {
        strategy: "reinstall",
        verifyOnly: true,
      });
      expect(verifyOnly.executedCommand).toBe("npm ci --ignore-scripts");
      expect(verifyOnly.scriptsDisabled).toBe(true);

      // Wake directly from quarantine
      const wakeFromQ = await wakeProject(store, rescanAfterSleep, { strategy: "from-quarantine" });
      expect(wakeFromQ.strategyUsed).toBe("from-quarantine");
      expect(wakeFromQ.verificationLevel).toBe("DEPENDENCY_VALIDATION_PASSED");

      // Remove node_modules and test mock reinstall runner + orbit dev trust gate
      await fs.rm(path.join(projDir, "node_modules"), { recursive: true, force: true });
      const rescanNoNm = (await scanProjects({ root, measureStorage: true })).projects[0];
      expect(rescanNoNm).toBeDefined();
      if (!rescanNoNm) return;

      // Also drop quarantine entries so `reinstall` runs through pmRunner mock
      for (const q of store.phase3.listQuarantineEntries(rescanNoNm.id)) {
        store.phase3.upsertQuarantineEntry({ ...q, status: "PURGED" });
      }
      await store.flush();

      const seenCalls: Array<{ exe: string; args: readonly string[] }> = [];
      const mockRunner = async (p: {
        executable: string;
        args: readonly string[];
        cwd: string;
      }) => {
        seenCalls.push({ exe: p.executable, args: p.args });
        await fs.mkdir(path.join(p.cwd, "node_modules", "next"), { recursive: true });
        await fs.writeFile(path.join(p.cwd, "node_modules", "next", "index.js"), "ok");
        return { exitCode: 0, stdout: "added 1 package", stderr: "" };
      };

      const devDry = await runOrbitDevWorkflow(store, rescanNoNm, { dryRun: true });
      expect(devDry.launched).toBe(false);
      expect(devDry.devExecutable).toBe("npm");

      // Launching without trustDevScript refuses untrusted dev script execution
      await expect(
        runOrbitDevWorkflow(store, rescanNoNm, {
          pmRunner: mockRunner,
          trustDevScript: false,
        }),
      ).rejects.toThrow(/--trust-scripts/);

      // Remove node_modules again if any and test full trusted dev launch
      const launchedBuilds: string[] = [];
      const trustedDev = await runOrbitDevWorkflow(store, rescanNoNm, {
        pmRunner: mockRunner,
        trustDevScript: true,
        devLauncher: async (p) => {
          launchedBuilds.push(`${p.executable} ${p.args.join(" ")}`);
          return { exitCode: 0 };
        },
      });
      expect(seenCalls[0]?.exe).toBe("npm");
      expect(seenCalls[0]?.args).toEqual(["ci", "--ignore-scripts"]);
      expect(launchedBuilds).toEqual(["npm run dev"]);
      expect(trustedDev.launched).toBe(true);
      expect(trustedDev.exitCode).toBe(0);
    } finally {
      await store.close();
    }
  });

  it("enforces workspace-root guard, skips protected projects in bulk plans, and supports bulk cancellation", async () => {
    const { root, qDir, store } = await setupEnv("bulk-ws");

    // 1. Monorepo root with one workspace member
    const monoRoot = path.join(root, "mono");
    const monoPkg = path.join(monoRoot, "packages", "web");
    await fs.mkdir(path.join(monoRoot, "node_modules"), { recursive: true });
    await fs.mkdir(monoPkg, { recursive: true });
    await fs.writeFile(
      path.join(monoRoot, "package.json"),
      JSON.stringify({ name: "mono-root", workspaces: ["packages/*"] }),
    );
    await fs.writeFile(path.join(monoRoot, "pnpm-workspace.yaml"), "packages:\n  - packages/*\n");
    await fs.writeFile(path.join(monoRoot, "pnpm-lock.yaml"), "lockfileVersion: '9.0'\n");
    await fs.writeFile(path.join(monoRoot, "node_modules", "shared.js"), Buffer.alloc(1024));
    await fs.writeFile(path.join(monoPkg, "package.json"), JSON.stringify({ name: "@mono/web" }));

    // 2. Protected standalone project & unprotected standalone project
    const protProj = path.join(root, "protected-app");
    await fs.mkdir(path.join(protProj, ".turbo"), { recursive: true });
    await fs.writeFile(
      path.join(protProj, "package.json"),
      JSON.stringify({ name: "protected-app" }),
    );
    await fs.writeFile(path.join(protProj, ".turbo", "t.bin"), Buffer.alloc(512));

    const freeProj = path.join(root, "free-app");
    await fs.mkdir(path.join(freeProj, ".vite"), { recursive: true });
    await fs.writeFile(
      path.join(freeProj, "package.json"),
      JSON.stringify({ name: "free-app", devDependencies: { vite: "6.0.0" } }),
    );
    await fs.writeFile(path.join(freeProj, ".vite", "v.bin"), Buffer.alloc(512));

    try {
      await protectProjectOrPath(store, {
        targetPath: protProj,
        scope: "full-project",
        reason: "Protected test fixture",
      });

      const scan = await scanProjects({ root, measureStorage: true });
      const rootProj = scan.projects.find((p) => p.name === "mono-root");
      expect(rootProj).toBeDefined();
      if (!rootProj) return;

      const hibPlan = await planProjectHibernation(store, {
        project: rootProj,
        allWorkspaceProjects: scan.projects,
        mode: "DEPENDENCIES_ONLY",
      });
      expect(hibPlan.affectedWorkspaceMembers.length).toBe(1);

      // Without workspaceMembersAcknowledged, hibernating root must refuse
      await expect(
        executeProjectHibernation(store, {
          project: rootProj,
          plan: hibPlan.plan,
          confirmPlanId: hibPlan.plan.planId,
          allWorkspaceProjects: scan.projects,
          workspaceMembersAcknowledged: false,
          quarantineBaseOverride: qDir,
        }),
      ).rejects.toThrow(/workspace member/);

      // Bulk selection excludes protected-app and operates cleanly on free-app with cancellation check
      const bulk = await planBulkOperation(store, {
        projects: scan.projects.filter((p) => p.name === "protected-app" || p.name === "free-app"),
        allWorkspaceProjects: scan.projects,
        operationType: "bulk-cleanup",
        includeCaches: true,
        includeDependencies: false,
      });
      expect(bulk.plan.projectIds).not.toContain(
        scan.projects.find((p) => p.name === "protected-app")?.id,
      );

      expect(bulk.plan.candidates.length).toBeGreaterThanOrEqual(1);
      const ctrl = new AbortController();
      ctrl.abort();
      const cancelledBulk = await executeBulkOperation(store, {
        plan: bulk.plan,
        confirmPlanId: bulk.plan.planId,
        projects: scan.projects,
        quarantineBaseOverride: qDir,
        signal: ctrl.signal,
      });
      expect(cancelledBulk.results.every((r) => r.status === "CANCELLED")).toBe(true);
    } finally {
      await store.close();
    }
  });
});
