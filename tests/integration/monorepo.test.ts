import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createOrbitEngine } from "@orbit/core";

const tempDirs: string[] = [];

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      await fs.rm(dir, { recursive: true, force: true });
    }
  }
});

describe("OrbitEngine cross-package integration", () => {
  it("runs offline workspace scan, stats summary, cache collection, and dry-run plans without touching files", async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "orbit-e2e-"));
    tempDirs.push(root);

    const projDir = path.join(root, "sample-next");
    await fs.mkdir(path.join(projDir, "node_modules"), { recursive: true });
    await fs.mkdir(path.join(projDir, ".next"), { recursive: true });
    const pkgPath = path.join(projDir, "package.json");
    const envPath = path.join(projDir, ".env");
    await fs.writeFile(
      pkgPath,
      JSON.stringify({ name: "sample-next", dependencies: { next: "16.0.0", react: "19.0.0" } }),
    );
    await fs.writeFile(path.join(projDir, "pnpm-lock.yaml"), "");
    await fs.writeFile(envPath, "SECRET_KEY=must_not_be_read");
    await fs.writeFile(path.join(projDir, "node_modules", "dep.js"), Buffer.alloc(4096));
    await fs.writeFile(path.join(projDir, ".next", "build.bin"), Buffer.alloc(1024));

    const engine = createOrbitEngine();
    expect(engine.cloudBoundary.mode).toBe("local-only");

    const scanResult = await engine.scan({ root });
    const stats = engine.summarizeStorage(scanResult);
    const caches = engine.collectCaches(scanResult);
    const cleanupPlan = engine.planCleanupDryRun(scanResult);
    const firstProj = scanResult.projects[0];
    if (!firstProj) throw new Error("Expected scanned project");
    const restorePlan = engine.planRestoreDryRun(firstProj);

    expect(stats.totalProjects).toBe(1);
    expect(stats.totalDependencyLogicalBytes).toBe(4096);
    expect(stats.totalCacheLogicalBytes).toBe(1024);
    expect(caches).toHaveLength(1);
    expect(cleanupPlan.dryRunOnly).toBe(true);
    expect(cleanupPlan.executionEnabled).toBe(false);
    expect(cleanupPlan.candidates).toHaveLength(2);
    expect(restorePlan.executionEnabled).toBe(false);
    expect(restorePlan.suggestedCommands).toContain("pnpm install --frozen-lockfile");

    expect(await fs.readFile(envPath, "utf8")).toBe("SECRET_KEY=must_not_be_read");
  });
});
