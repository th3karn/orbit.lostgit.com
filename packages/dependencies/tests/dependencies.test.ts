import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  NpmAdapter,
  PnpmAdapter,
  createPhaseOneReadOnlyLifecycleStub,
  detectPackageManagerForProject,
  parsePackageManifestFile,
  parsePnpmWorkspaceYaml,
} from "@orbit/dependencies";

const tempDirs: string[] = [];

async function makeTempDir(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "orbit-deps-test-"));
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

describe("@orbit/dependencies", () => {
  it("parses package.json safely and classifies git, alias, workspace, local, peer, and optional dependencies", async () => {
    const dir = await makeTempDir();
    const pkgPath = path.join(dir, "package.json");
    await fs.writeFile(
      pkgPath,
      JSON.stringify({
        name: "sample-app",
        packageManager: "pnpm@10.0.0",
        engines: { node: ">=20.18.0" },
        dependencies: {
          react: "^19.0.0",
          "@orbit/core": "workspace:*",
          "git-pkg": "github:lostgit/sample",
          "alias-pkg": "npm:lodash@^4.17.21",
          "local-pkg": "file:../local",
        },
        devDependencies: { typescript: "5.9.3" },
        peerDependencies: { zod: "^4.0.0" },
        optionalDependencies: { fsevents: "^2.3.3" },
      }),
    );

    const parsed = await parsePackageManifestFile(pkgPath);
    expect(parsed.exists).toBe(true);
    expect(parsed.valid).toBe(true);
    if (!parsed.manifest) throw new Error("Expected manifest");

    const pnpm = new PnpmAdapter();
    const counts = pnpm.countDependencies(parsed.manifest);
    expect(counts.dependencyCount).toBe(5);
    expect(counts.devDependencyCount).toBe(1);
    expect(counts.peerDependencyCount).toBe(1);
    expect(counts.optionalDependencyCount).toBe(1);

    expect(
      counts.dependencies.find((d) => d.name === "@orbit/core")?.version.isWorkspaceProtocol,
    ).toBe(true);
    expect(counts.dependencies.find((d) => d.name === "git-pkg")?.version.isGitDependency).toBe(
      true,
    );
    expect(counts.dependencies.find((d) => d.name === "alias-pkg")?.version.isAlias).toBe(true);
    expect(counts.dependencies.find((d) => d.name === "local-pkg")?.version.isLocalPath).toBe(true);
    expect(counts.dependencies.find((d) => d.name === "typescript")?.version.exact).toBe("5.9.3");
  });

  it("detects npm-shrinkwrap, conflicting lockfiles, and suggests frozen installs", async () => {
    const dir = await makeTempDir();
    await fs.writeFile(path.join(dir, "package.json"), JSON.stringify({ name: "conflict-app" }));
    await fs.writeFile(path.join(dir, "npm-shrinkwrap.json"), "{}");
    await fs.writeFile(path.join(dir, "yarn.lock"), "");

    const parsed = await parsePackageManifestFile(path.join(dir, "package.json"));
    const detection = await detectPackageManagerForProject(dir, parsed.manifest);
    expect(detection.conflicts.length).toBeGreaterThan(0);
    expect(new NpmAdapter().suggestInstallCommands(true)).toContain("npm ci");
  });

  it("parses pnpm-workspace.yaml patterns and keeps lifecycle mutations disabled", async () => {
    const dir = await makeTempDir();
    const yamlPath = path.join(dir, "pnpm-workspace.yaml");
    await fs.writeFile(yamlPath, "packages:\n  - \"apps/*\"\n  - 'packages/*'\n");

    const patterns = await parsePnpmWorkspaceYaml(yamlPath);
    expect(patterns).toEqual(["apps/*", "packages/*"]);

    const lifecycle = createPhaseOneReadOnlyLifecycleStub();
    const installRes = await lifecycle.install({ projectPath: dir, packageManager: "pnpm" });
    expect(installRes.executed).toBe(false);
    expect(installRes.supportedInCurrentPhase).toBe(false);
  });
});
