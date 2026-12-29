import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { scanProjects, scanWorkspaces } from "@orbit/scanner";
import { OrbitError } from "@orbit/types";

const tempDirs: string[] = [];

async function makeTempDir(prefix = "orbit-scanner-test-"): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

async function createJson(filePath: string, data: unknown): Promise<void> {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, JSON.stringify(data, null, 2), "utf8");
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      if (process.platform !== "win32") {
        await fs.chmod(dir, 0o755).catch(() => undefined);
      }
      await fs.rm(dir, { recursive: true, force: true });
    }
  }
});

describe("scanProjects & scanWorkspaces", () => {
  it("detects npm, npm-shrinkwrap, pnpm, yarn, bun, frameworks, technologies, spaces, and Unicode", async () => {
    const root = await makeTempDir();

    const nextDir = path.join(root, "client projects", "next storefront");
    await createJson(path.join(nextDir, "package.json"), {
      name: "next-storefront",
      dependencies: { next: "16.0.0", react: "19.0.0", "react-dom": "19.0.0" },
      devDependencies: { typescript: "5.9.3", tailwindcss: "4.0.0" },
      peerDependencies: { sharp: "^0.33.0" },
      optionalDependencies: { fsevents: "^2.3.0" },
    });
    await fs.writeFile(path.join(nextDir, "npm-shrinkwrap.json"), "{}");
    await fs.mkdir(path.join(nextDir, "node_modules", "next"), { recursive: true });
    await fs.writeFile(path.join(nextDir, "node_modules", "next", "index.js"), Buffer.alloc(1024));
    await fs.mkdir(path.join(nextDir, ".next"), { recursive: true });
    await fs.writeFile(path.join(nextDir, ".next", "cache.bin"), Buffer.alloc(512));

    const expressDir = path.join(root, "项目-тест", "api-service");
    await createJson(path.join(expressDir, "package.json"), {
      name: "api-service",
      dependencies: { express: "5.0.0" },
      engines: { node: ">=20" },
    });
    await fs.writeFile(path.join(expressDir, "pnpm-lock.yaml"), "lockfileVersion: '9.0'\n");

    const yarnDir = path.join(root, "yarn-app");
    await createJson(path.join(yarnDir, "package.json"), {
      name: "yarn-app",
      dependencies: { vite: "6.0.0", vue: "3.5.0" },
    });
    await fs.writeFile(path.join(yarnDir, "yarn.lock"), "");

    const bunDir = path.join(root, "bun-app");
    await createJson(path.join(bunDir, "package.json"), {
      name: "bun-app",
      dependencies: { astro: "5.0.0" },
    });
    await fs.writeFile(path.join(bunDir, "bun.lock"), "{}");

    const result = await scanProjects({ root, maxDepth: 6, concurrency: 4 });
    expect(result.cancelled).toBe(false);
    expect(result.schemaVersion).toBe("1.0.0");
    expect(result.projects).toHaveLength(4);

    const byName = new Map(result.projects.map((p) => [p.name, p]));

    const nextProj = byName.get("next-storefront")!;
    expect(nextProj.packageManager).toBe("npm");
    expect(nextProj.frameworks).toContain("Next.js");
    expect(nextProj.frameworks).toContain("React");
    expect(nextProj.technologies).toContain("TypeScript");
    expect(nextProj.technologies).toContain("Tailwind CSS");
    expect(nextProj.peerDependencyCount).toBe(1);
    expect(nextProj.optionalDependencyCount).toBe(1);
    expect(nextProj.hasNodeModules).toBe(true);
    expect(nextProj.logicalDependencyBytes).toBe(1024);
    expect(nextProj.logicalCacheBytes).toBe(512);
    expect(nextProj.status).toBe("active");

    const expressProj = byName.get("api-service")!;
    expect(expressProj.packageManager).toBe("pnpm");
    expect(expressProj.frameworks).toContain("Express");
    expect(expressProj.frameworks).toContain("Node.js");
    expect(expressProj.status).toBe("missing-dependencies");

    expect(byName.get("yarn-app")?.packageManager).toBe("yarn");
    expect(byName.get("bun-app")?.packageManager).toBe("bun");
  });

  it("supports multiple scan roots and deduplicates identical canonical roots", async () => {
    const rootA = await makeTempDir("orbit-root-a-");
    const rootB = await makeTempDir("orbit-root-b-");
    await createJson(path.join(rootA, "app-a", "package.json"), { name: "app-a" });
    await createJson(path.join(rootB, "app-b", "package.json"), { name: "app-b" });

    const res = await scanWorkspaces({ roots: [rootA, rootA, rootB] });
    expect(res.rootPaths).toHaveLength(2);
    expect(res.projects.map((p) => p.name).sort()).toEqual(["app-a", "app-b"]);
  });

  it("rejects files passed as root, missing roots, invalid depth/concurrency, and oversized manifests", async () => {
    const root = await makeTempDir();
    const plainFile = path.join(root, "file.txt");
    await fs.writeFile(plainFile, "hello");

    await expect(scanProjects({ root: plainFile })).rejects.toMatchObject({
      code: "PATH_NOT_DIRECTORY",
    } satisfies Partial<OrbitError>);

    await expect(scanProjects({ root: path.join(root, "missing-dir") })).rejects.toMatchObject({
      code: "PATH_NOT_FOUND",
    } satisfies Partial<OrbitError>);

    await expect(scanProjects({ root, maxDepth: -1 })).rejects.toMatchObject({
      code: "INVALID_ARGUMENT",
    });

    await expect(scanProjects({ root, concurrency: 0 })).rejects.toMatchObject({
      code: "INVALID_ARGUMENT",
    });

    // Oversized package.json (> 5 MiB)
    const hugeProj = path.join(root, "huge-manifest");
    await fs.mkdir(hugeProj, { recursive: true });
    await fs.writeFile(
      path.join(hugeProj, "package.json"),
      `{"name":"huge","pad":"${"x".repeat(5 * 1024 * 1024 + 64)}"}`,
    );
    const hugeRes = await scanProjects({ root });
    expect(hugeRes.projects[0]?.status).toBe("malformed-manifest");
    expect(hugeRes.projects[0]?.warnings.some((w) => w.includes("exceeds"))).toBe(true);
  });

  it("handles monorepo workspaces and nested projects deterministically", async () => {
    const root = await makeTempDir();
    const monoDir = path.join(root, "my-monorepo");
    await createJson(path.join(monoDir, "package.json"), { name: "my-monorepo", private: true });
    await fs.writeFile(
      path.join(monoDir, "pnpm-workspace.yaml"),
      "packages:\n  - 'apps/*'\n  - 'packages/*'\n",
    );
    await fs.writeFile(path.join(monoDir, "pnpm-lock.yaml"), "lockfileVersion: '9.0'\n");

    const webDir = path.join(monoDir, "apps", "web");
    await createJson(path.join(webDir, "package.json"), {
      name: "@mono/web",
      dependencies: { react: "19.0.0" },
    });

    const coreDir = path.join(monoDir, "packages", "core");
    await createJson(path.join(coreDir, "package.json"), {
      name: "@mono/core",
      private: false,
    });

    const result = await scanProjects({ root, maxDepth: 6 });
    expect(result.projects).toHaveLength(3);

    const monoRoot = result.projects.find((p) => p.name === "my-monorepo")!;
    const webPkg = result.projects.find((p) => p.name === "@mono/web")!;
    const corePkg = result.projects.find((p) => p.name === "@mono/core")!;

    expect(monoRoot.projectType).toBe("monorepo-root");
    expect(webPkg.projectType).toBe("workspace-package");
    expect(webPkg.workspaceMembership.rootProjectId).toBe(monoRoot.id);
    expect(corePkg.workspaceMembership.rootProjectId).toBe(monoRoot.id);
  });

  it("handles missing package.json, invalid package.json, multiple lockfiles, and empty directories", async () => {
    const root = await makeTempDir();
    await fs.mkdir(path.join(root, "empty-folder"), { recursive: true });

    const missingManifestDir = path.join(root, "lockfile-only");
    await fs.mkdir(missingManifestDir, { recursive: true });
    await fs.writeFile(path.join(missingManifestDir, "package-lock.json"), "{}");

    const corruptDir = path.join(root, "corrupt-json");
    await fs.mkdir(corruptDir, { recursive: true });
    await fs.writeFile(path.join(corruptDir, "package.json"), "{ invalid json");

    const conflictDir = path.join(root, "conflicting-locks");
    await createJson(path.join(conflictDir, "package.json"), { name: "conflicting-locks" });
    await fs.writeFile(path.join(conflictDir, "package-lock.json"), "{}");
    await fs.writeFile(path.join(conflictDir, "pnpm-lock.yaml"), "");

    const result = await scanProjects({ root });
    expect(result.projects).toHaveLength(3);
    expect(result.summary?.hasRecoverableFailures).toBe(true);
    expect(result.projects.find((p) => p.name === "lockfile-only")?.status).toBe(
      "malformed-manifest",
    );
    expect(result.projects.find((p) => p.name === "corrupt-json")?.status).toBe(
      "malformed-manifest",
    );
    expect(result.projects.find((p) => p.name === "conflicting-locks")?.status).toBe(
      "conflicting-lockfiles",
    );
  });

  it("respects maxDepth, AbortSignal cancellation, broken symlinks, and Windows junctions", async () => {
    const root = await makeTempDir();
    await createJson(path.join(root, "level1", "package.json"), { name: "level1" });
    await createJson(path.join(root, "a", "b", "deep-proj", "package.json"), { name: "deep-proj" });

    const loopPath = path.join(root, "loop-back");
    const brokenTarget = path.join(root, "nonexistent-target-for-link");
    const brokenLink = path.join(root, "broken-link");
    if (process.platform === "win32") {
      await fs.symlink(root, loopPath, "junction");
      await fs.symlink(brokenTarget, brokenLink, "junction").catch(() => undefined);
    } else {
      await fs.symlink(root, loopPath, "dir");
      await fs.symlink(brokenTarget, brokenLink, "dir");
    }

    const shallowResult = await scanProjects({ root, maxDepth: 1 });
    expect(shallowResult.projects.map((p) => p.name)).toEqual(["level1"]);

    const deepResult = await scanProjects({ root, maxDepth: 5 });
    expect(deepResult.projects.map((p) => p.name).sort()).toEqual(["deep-proj", "level1"]);

    const controller = new AbortController();
    controller.abort();
    const cancelledResult = await scanProjects({ root, signal: controller.signal });
    expect(cancelledResult.cancelled).toBe(true);
    expect(cancelledResult.projects).toHaveLength(0);
  });
});
