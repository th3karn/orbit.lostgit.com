import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { scanProjects } from "@orbit/scanner";
import {
  assessProjectMigrationCompatibility,
  buildDependencyGraphFromLockfile,
  buildSanitizedSubprocessEnv,
  compareDependencyGraphs,
  parsePackageManifestFile,
  queryDirectDependencies,
  queryReverseDependencies,
  queryTransitiveDependencies,
  redactCredentialsFromOutput,
  resolveProjectBackend,
  validatePackageSpec,
} from "../src/index.js";

const tempDirs: string[] = [];

async function makeTempDir(label: string) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), `orbit-deps-${label}-`));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) await fs.rm(dir, { recursive: true, force: true });
  }
});

describe("@orbit/dependencies graphs, security, detection, and compatibility", () => {
  it("validates package specs safely and redacts secrets & env variables", () => {
    expect(validatePackageSpec("express").valid).toBe(true);
    expect(validatePackageSpec("@types/node@22.15.0").valid).toBe(true);
    expect(validatePackageSpec("--eval=bad").valid).toBe(false);
    expect(validatePackageSpec("express; rm -rf /").valid).toBe(false);
    expect(validatePackageSpec("lodash\npostinstall").valid).toBe(false);

    const redacted = redactCredentialsFromOutput(
      "Authorization: Bearer abcdef123456789 _authToken=secretXYZ https://user:pass@reg.example.com/pkg ghp_1234567890abcdef npm_1234567890abcdefgh",
    );
    expect(redacted).not.toContain("abcdef123456789");
    expect(redacted).not.toContain("secretXYZ");
    expect(redacted).not.toContain("user:pass");
    expect(redacted).not.toContain("ghp_1234567890abcdef");
    expect(redacted).not.toContain("npm_1234567890abcdefgh");

    const env = buildSanitizedSubprocessEnv({
      baseEnv: {
        PATH: "/usr/bin",
        NODE_PATH: "/evil/global",
        GITHUB_TOKEN: "secret",
        AWS_SECRET_ACCESS_KEY: "secret",
      },
      backend: "yarn-modern",
      disableScripts: true,
    });
    expect(env.NODE_PATH).toBeUndefined();
    expect(env.GITHUB_TOKEN).toBeUndefined();
    expect(env.AWS_SECRET_ACCESS_KEY).toBeUndefined();
    expect(env.YARN_ENABLE_SCRIPTS).toBe("0");
  });

  it("distinguishes Yarn Classic vs Yarn Modern and parses npm & pnpm lockfiles into semantic graphs", async () => {
    const root = await makeTempDir("graphs");
    const yarnMod = path.join(root, "yarn-mod");
    await fs.mkdir(yarnMod, { recursive: true });
    await fs.writeFile(path.join(yarnMod, "yarn.lock"), "__metadata:\n  version: 8\n");
    await fs.writeFile(path.join(yarnMod, ".yarnrc.yml"), "nodeLinker: pnp\n");
    expect(await resolveProjectBackend(yarnMod, null, [path.join(yarnMod, "yarn.lock")])).toBe(
      "yarn-modern",
    );

    const yarnClassic = path.join(root, "yarn-v1");
    await fs.mkdir(yarnClassic, { recursive: true });
    await fs.writeFile(path.join(yarnClassic, "yarn.lock"), "# yarn lockfile v1\n");
    expect(
      await resolveProjectBackend(yarnClassic, null, [path.join(yarnClassic, "yarn.lock")]),
    ).toBe("yarn-classic");

    // Parse package-lock.json v3 and pnpm-lock.yaml v9 and diff them semantically
    const projDir = path.join(root, "proj");
    await fs.mkdir(projDir, { recursive: true });
    const manifestPath = path.join(projDir, "package.json");
    await fs.writeFile(
      manifestPath,
      JSON.stringify({ name: "proj", dependencies: { alpha: "1.0.0" } }),
    );
    const npmLock = path.join(projDir, "package-lock.json");
    await fs.writeFile(
      npmLock,
      JSON.stringify({
        name: "proj",
        lockfileVersion: 3,
        packages: {
          "": { name: "proj", dependencies: { alpha: "1.0.0" } },
          "node_modules/alpha": {
            version: "1.0.0",
            integrity: "sha512-aaa",
            dependencies: { beta: "2.0.0" },
          },
          "node_modules/beta": {
            version: "2.0.0",
            integrity: "sha512-bbb",
          },
        },
      }),
    );
    const pnpmLock = path.join(projDir, "pnpm-lock.yaml");
    await fs.writeFile(
      pnpmLock,
      [
        "lockfileVersion: '9.0'",
        "importers:",
        "  .:",
        "    dependencies:",
        "      alpha:",
        "        specifier: 1.0.0",
        "        version: 1.0.0",
        "packages:",
        "  alpha@1.0.0:",
        "    resolution: {integrity: sha512-aaa}",
        "  beta@2.1.0:",
        "    resolution: {integrity: sha512-ccc}",
        "snapshots:",
        "  alpha@1.0.0:",
        "    dependencies:",
        "      beta: 2.1.0",
        "  beta@2.1.0: {}",
      ].join("\n"),
    );

    const parsedManifest = await parsePackageManifestFile(manifestPath);
    const npmGraph = await buildDependencyGraphFromLockfile({
      projectId: "p1",
      projectName: "proj",
      projectPath: projDir,
      backend: "npm",
      manifest: parsedManifest.manifest,
      lockfilePath: npmLock,
    });
    const pnpmGraph = await buildDependencyGraphFromLockfile({
      projectId: "p1",
      projectName: "proj",
      projectPath: projDir,
      backend: "pnpm",
      manifest: parsedManifest.manifest,
      lockfilePath: pnpmLock,
    });

    expect(queryDirectDependencies(npmGraph).map((n) => n.name)).toContain("alpha");
    expect(queryTransitiveDependencies(npmGraph, "alpha").map((n) => n.name)).toContain("beta");
    expect(queryReverseDependencies(npmGraph, "beta").map((n) => n.name)).toContain("alpha");

    const diffs = compareDependencyGraphs(npmGraph, pnpmGraph);
    const betaDiff = diffs.find((d) => d.packageName === "beta");
    expect(betaDiff?.category).toBe("RESOLUTION_CHANGED");
    expect(betaDiff?.fromVersion).toBe("2.0.0");
    expect(betaDiff?.toVersion).toBe("2.1.0");
  });

  it("classifies npm -> pnpm migration compatibility accurately across risk categories", async () => {
    const root = await makeTempDir("compat");

    // Clean npm project -> SUPPORTED
    const clean = path.join(root, "clean-npm");
    await fs.mkdir(clean, { recursive: true });
    await fs.writeFile(
      path.join(clean, "package.json"),
      JSON.stringify({ name: "clean-npm", dependencies: { lodash: "4.17.21" } }),
    );
    await fs.writeFile(
      path.join(clean, "package-lock.json"),
      JSON.stringify({ lockfileVersion: 3, packages: {} }),
    );

    // Risky npm project (.npmrc private registry + .pnpmfile.cjs + file: dep) -> MANUAL_REVIEW_REQUIRED
    const risky = path.join(root, "risky-npm");
    await fs.mkdir(risky, { recursive: true });
    await fs.writeFile(
      path.join(risky, "package.json"),
      JSON.stringify({
        name: "risky-npm",
        dependencies: { localpkg: "file:../local", sharp: "0.33.0" },
      }),
    );
    await fs.writeFile(
      path.join(risky, "package-lock.json"),
      JSON.stringify({ lockfileVersion: 3, packages: {} }),
    );
    await fs.writeFile(path.join(risky, ".npmrc"), "@corp:registry=https://npm.corp.example/\n");
    await fs.writeFile(path.join(risky, ".pnpmfile.cjs"), "module.exports = {};\n");

    // Missing lockfile -> BLOCKED
    const noLock = path.join(root, "no-lock");
    await fs.mkdir(noLock, { recursive: true });
    await fs.writeFile(
      path.join(noLock, "package.json"),
      JSON.stringify({ name: "no-lock", packageManager: "npm@11.0.0" }),
    );

    const scan = await scanProjects({ root, measureStorage: false });
    const cClean = scan.projects.find((p) => p.name === "clean-npm");
    const cRisky = scan.projects.find((p) => p.name === "risky-npm");
    const cNoLock = scan.projects.find((p) => p.name === "no-lock");
    expect(cClean && cRisky && cNoLock).toBeTruthy();
    if (!cClean || !cRisky || !cNoLock) return;

    expect((await assessProjectMigrationCompatibility(cClean)).compatibility).toBe("SUPPORTED");
    const riskyAssess = await assessProjectMigrationCompatibility(cRisky);
    expect(riskyAssess.compatibility).toBe("MANUAL_REVIEW_REQUIRED");
    expect(riskyAssess.hasPrivateRegistryConfig).toBe(true);
    expect(riskyAssess.hasLocalFileDeps).toBe(true);
    expect(riskyAssess.hasNativeIndicators).toBe(true);
    expect((await assessProjectMigrationCompatibility(cNoLock)).compatibility).toBe("BLOCKED");
  });
});
