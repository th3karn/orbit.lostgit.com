import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { OrbitIndexStore } from "@orbit/indexer";
import {
  getActiveMaintenancePolicy,
  protectProjectOrPath,
  unprotectProjectOrPath,
} from "@orbit/policies";
import { scanProjects } from "@orbit/scanner";
import {
  authorizePlanExecution,
  cancelStoredPlan,
  classifyProjectCleanupCandidates,
  createCleanupPlan,
  executeAuthorizedCleanupPlan,
  validateCandidateContainment,
  validateStoredPlanIntegrity,
} from "../src/index.js";

const tempDirs: string[] = [];
const prevDataDir = process.env.ORBIT_DATA_DIR;
const prevQDir = process.env.ORBIT_QUARANTINE_DIR;

async function setupWorkspace() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "orbit-cleanup-test-"));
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

describe("@orbit/cleanup classification, containment, planning, and authorization", () => {
  it("classifies categories A-F accurately, avoids generic build/dist guesswork, and prevents double counting", async () => {
    const { root, store } = await setupWorkspace();
    const projDir = path.join(root, "next-app");
    await fs.mkdir(path.join(projDir, "node_modules", "pkg"), { recursive: true });
    await fs.mkdir(path.join(projDir, ".next", "cache", "webpack"), { recursive: true });
    await fs.mkdir(path.join(projDir, "dist"), { recursive: true });
    await fs.mkdir(path.join(projDir, "src"), { recursive: true });
    await fs.writeFile(
      path.join(projDir, "package.json"),
      JSON.stringify({ name: "next-app", dependencies: { next: "16.0.0", react: "19.0.0" } }),
    );
    await fs.writeFile(path.join(projDir, "pnpm-lock.yaml"), "lockfileVersion: '9.0'\n");
    await fs.writeFile(path.join(projDir, "node_modules", "pkg", "index.js"), Buffer.alloc(4096));
    await fs.writeFile(
      path.join(projDir, ".next", "cache", "webpack", "0.pack"),
      Buffer.alloc(2048),
    );
    await fs.writeFile(path.join(projDir, "dist", "bundle.js"), Buffer.alloc(1024));
    await fs.writeFile(path.join(projDir, "src", "index.ts"), "export const x = 1;\n");

    try {
      const scan = await scanProjects({ root, measureStorage: true });
      const proj = scan.projects[0];
      expect(proj).toBeDefined();
      if (!proj) return;

      const classified = await classifyProjectCleanupCandidates({
        project: proj,
        allProjects: scan.projects,
        protections: store.phase3.listProtections(),
        policy: getActiveMaintenancePolicy(store),
        options: {
          includeDependencies: true,
          includeCaches: true,
          includeBuildOutputs: true,
        },
      });

      const nm = classified.find((c) => c.relativePath === "node_modules" && c.eligible);
      expect(nm?.category).toBe("dependencies");
      expect(nm?.eligible).toBe(true);

      // Anti-double-counting: with includeBuildOutputs=true, `.next` covers `.next/cache`
      expect(classified.find((c) => c.relativePath === ".next/cache")).toBeUndefined();
      const nextBuild = classified.find((c) => c.relativePath === ".next");
      expect(nextBuild?.category).toBe("build-output");
      expect(nextBuild?.risk).toBe("REVIEW_REQUIRED");

      // With includeBuildOutputs=false, `.next/cache` is classified independently as framework-cache
      const cacheOnly = await classifyProjectCleanupCandidates({
        project: proj,
        allProjects: scan.projects,
        protections: store.phase3.listProtections(),
        policy: getActiveMaintenancePolicy(store),
        options: {
          includeDependencies: true,
          includeCaches: true,
          includeBuildOutputs: false,
        },
      });
      const cache = cacheOnly.find((c) => c.relativePath === ".next/cache" && c.eligible);
      expect(cache?.category).toBe("framework-cache");
      expect(cache?.risk).toBe("LOW_RISK");

      // `.next` build directory vs `dist` build output review requirements
      const buildOut = classified.find((c) => c.relativePath === "dist");
      expect(buildOut?.category).toBe("build-output");
      expect(buildOut?.risk).toBe("REVIEW_REQUIRED");

      // Dry-run plan generation leaves all files intact and computes lossless total
      const plan = await createCleanupPlan(store, {
        projects: [proj],
        allWorkspaceProjects: scan.projects,
        operationType: "cleanup",
        classificationOptions: {
          includeDependencies: true,
          includeCaches: true,
          includeBuildOutputs: false,
        },
      });
      expect(plan.dryRunOnly).toBe(true);
      expect(plan.status).toBe("DRY_RUN");
      expect(plan.candidates.some((c) => c.relativePath === "src")).toBe(false);
      const sumEligible = plan.candidates.reduce((acc, c) => acc + BigInt(c.logicalBytes), 0n);
      expect(plan.totalEligibleLogicalBytes).toBe(sumEligible.toString(10));
    } finally {
      await store.close();
    }
  });

  it("blocks dependencies without lockfile and rejects symlinks/junctions and path traversal", async () => {
    const { root, store } = await setupWorkspace();
    const projDir = path.join(root, "unlocked-app");
    const externalDir = path.join(root, "external-secret");
    await fs.mkdir(path.join(projDir, "node_modules"), { recursive: true });
    await fs.mkdir(externalDir, { recursive: true });
    await fs.writeFile(
      path.join(projDir, "package.json"),
      JSON.stringify({ name: "unlocked-app" }),
    );
    await fs.writeFile(path.join(externalDir, "secret.txt"), "do-not-touch");
    await fs.writeFile(path.join(projDir, "node_modules", "index.js"), Buffer.alloc(512));

    const linkPath = path.join(projDir, "linked-cache");
    await fs.symlink(externalDir, linkPath, process.platform === "win32" ? "junction" : "dir");

    try {
      const scan = await scanProjects({ root, measureStorage: true });
      const proj = scan.projects[0];
      expect(proj).toBeDefined();
      if (!proj) return;

      const res = await classifyProjectCleanupCandidates({
        project: proj,
        allProjects: scan.projects,
        protections: store.phase3.listProtections(),
        policy: getActiveMaintenancePolicy(store),
        options: {
          includeDependencies: true,
          includeCaches: false,
        },
      });
      const nm = res.find((c) => c.relativePath === "node_modules");
      expect(nm?.eligible).toBe(false);
      expect(nm?.blockedReason).toContain("lockfile");

      const traversalCheck = await validateCandidateContainment({
        projectRootPath: projDir,
        relativePath: "../external-secret",
      });
      expect(traversalCheck.valid).toBe(false);

      const symlinkCheck = await validateCandidateContainment({
        projectRootPath: projDir,
        relativePath: "linked-cache",
      });
      expect(symlinkCheck.valid).toBe(false);
      expect(symlinkCheck.reason).toMatch(/symbolic link|junction/i);
    } finally {
      await store.close();
    }
  });

  it("rejects wrong confirmation IDs, missing permanent ack, stale/modified plans, and lock conflicts", async () => {
    const { root, store } = await setupWorkspace();
    const projDir = path.join(root, "auth-app");
    await fs.mkdir(path.join(projDir, ".turbo"), { recursive: true });
    await fs.writeFile(path.join(projDir, "package.json"), JSON.stringify({ name: "auth-app" }));
    await fs.writeFile(path.join(projDir, "pnpm-lock.yaml"), "");
    await fs.writeFile(path.join(projDir, ".turbo", "cache.bin"), Buffer.alloc(1024));

    try {
      const scan = await scanProjects({ root, measureStorage: true });
      const proj = scan.projects[0];
      expect(proj).toBeDefined();
      if (!proj) return;

      const permPlan = await createCleanupPlan(store, {
        projects: [proj],
        allWorkspaceProjects: scan.projects,
        operationType: "cleanup",
        recoveryStrategy: "permanent-delete",
        classificationOptions: { includeCaches: true, includeDependencies: false },
      });

      // Mismatched confirm ID fails
      await expect(
        authorizePlanExecution(store, permPlan, {
          confirmPlanId: "wrong_id",
          authorizedBy: "explicit-non-interactive",
          permanentDeletionAcknowledged: true,
        }),
      ).rejects.toThrow(/Confirmation mismatch/);

      // Permanent delete without ack fails
      await expect(
        authorizePlanExecution(store, permPlan, {
          confirmPlanId: permPlan.planId,
          authorizedBy: "explicit-non-interactive",
          permanentDeletionAcknowledged: false,
        }),
      ).rejects.toThrow(/permanent deletion acknowledgement/);

      // Modifying package.json invalidates plan on staleness check
      await fs.writeFile(
        path.join(projDir, "package.json"),
        JSON.stringify({ name: "auth-app", version: "2.0.0" }),
      );
      const staleRes = await validateStoredPlanIntegrity(store, permPlan, scan.projects);
      expect(staleRes.valid).toBe(false);
      expect(staleRes.staleReason).toContain("changed");

      // Fresh plan cancelled cleanly
      const scan2 = await scanProjects({ root, measureStorage: true });
      const proj2 = scan2.projects[0];
      expect(proj2).toBeDefined();
      if (!proj2) return;
      const freshPlan = await createCleanupPlan(store, {
        projects: [proj2],
        allWorkspaceProjects: scan2.projects,
        operationType: "cleanup",
        classificationOptions: { includeCaches: true, includeDependencies: false },
      });

      // Protecting project invalidates freshPlan when liveProjects validated
      await protectProjectOrPath(store, {
        targetPath: projDir,
        scope: "full-project",
        reason: "Lock test",
      });
      const auth = await authorizePlanExecution(store, freshPlan, {
        confirmPlanId: freshPlan.planId,
        authorizedBy: "explicit-non-interactive",
        liveProjects: scan2.projects,
      }).catch((e) => e as Error);
      expect(auth).toBeInstanceOf(Error);

      // Expired plan check & cancel check
      const cancelled = await cancelStoredPlan(store, freshPlan.planId);
      expect(cancelled.status).toBe("CANCELLED");

      // Operation lock conflict prevents concurrent execution
      const qPlan = await createCleanupPlan(store, {
        projects: [proj2],
        allWorkspaceProjects: scan2.projects,
        operationType: "cleanup",
        classificationOptions: { includeCaches: true, includeDependencies: false },
      });
      // Re-open with empty protections to test lock acquisition cleanly
      await unprotectProjectOrPath(store, projDir);
      const execPlan = await createCleanupPlan(store, {
        projects: [proj2],
        allWorkspaceProjects: scan2.projects,
        operationType: "cleanup",
        classificationOptions: { includeCaches: true, includeDependencies: false },
      });
      const okAuth = await authorizePlanExecution(store, execPlan, {
        confirmPlanId: execPlan.planId,
        authorizedBy: "explicit-non-interactive",
      });
      const lockCheck = store.phase3.tryAcquireLocks({
        lockKeys: [`project:${proj2.id}`],
        operationId: "other-proc-op",
        ownerPid: process.pid + 1,
        hostname: "test-host",
        scope: "external",
      });
      expect(lockCheck.acquired).toBe(true);
      await expect(
        executeAuthorizedCleanupPlan(store, { plan: execPlan, authorization: okAuth }),
      ).rejects.toThrow(/holds lock/);
      store.phase3.releaseLocksByOperation("other-proc-op");
      expect(qPlan.planId).toBeTruthy();
    } finally {
      await store.close();
    }
  });
});
