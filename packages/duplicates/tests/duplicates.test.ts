import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { Project } from "@orbit/types";
import { analyzeDuplicateFiles, analyzeInstalledPackagesDetailed } from "../src/index.js";

const tempDirs: string[] = [];

async function makeTempDir(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "orbit-dup-p2-"));
  tempDirs.push(dir);
  return dir;
}

function makeProjectStub(
  id: string,
  dirPath: string,
  pm: Project["packageManager"] = "npm",
): Project {
  return {
    id,
    name: id,
    path: dirPath,
    canonicalPath: dirPath,
    projectType: "application",
    status: "active",
    frameworks: ["Node.js"],
    packageManager: pm,
    declaredPackageManager: null,
    lockfilePaths: [],
    dependencyCount: 1,
    devDependencyCount: 0,
    nodeEngines: null,
    hasNodeModules: true,
    logicalDependencyBytes: 0,
    logicalCacheBytes: 0,
    logicalBuildBytes: 0,
    physicalSizeBytes: null,
    physicalSizeStatus: "unavailable",
    physicalSizeNote: null,
    directories: [],
    lastModifiedAt: new Date().toISOString(),
    hasGitRepository: false,
    workspaceMembership: {
      isWorkspaceRoot: false,
      isWorkspaceMember: false,
      rootProjectId: null,
      rootPath: null,
      workspacePatterns: [],
    },
    scannedAt: new Date().toISOString(),
    scanCompleteness: "complete",
    warnings: [],
  };
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const d = tempDirs.pop();
    if (d) await fs.rm(d, { recursive: true, force: true });
  }
});

describe("Phase 02 Duplicate File & Package Detection", () => {
  it("distinguishes quick size candidates, standard SHA-256 matches, deep byte verification, hard links, and .env exclusions", async () => {
    const root = await makeTempDir();
    const p1 = path.join(root, "app-a");
    const p2 = path.join(root, "app-b");
    await fs.mkdir(path.join(p1, "node_modules", "pkg"), { recursive: true });
    await fs.mkdir(path.join(p2, "node_modules", "pkg"), { recursive: true });

    const payloadIdentical = Buffer.alloc(8192, 0x42);
    const payloadSameSizeDiff = Buffer.alloc(8192, 0x43);
    const hardLinkSource = path.join(root, "shared-hardlink.bin");
    await fs.writeFile(hardLinkSource, Buffer.alloc(8192, 0x44));

    // Identical content under distinct file identities -> duplicate
    await fs.writeFile(path.join(p1, "node_modules", "pkg", "same.bin"), payloadIdentical);
    await fs.writeFile(path.join(p2, "node_modules", "pkg", "same.bin"), payloadIdentical);

    // Equal byte size but DIFFERENT content -> must NOT match under standard/deep
    await fs.writeFile(path.join(p1, "node_modules", "pkg", "diff.bin"), payloadSameSizeDiff);

    // Zero-length files -> must be skipped
    await fs.writeFile(path.join(p1, "node_modules", "pkg", "empty.bin"), Buffer.alloc(0));
    await fs.writeFile(path.join(p2, "node_modules", "pkg", "empty.bin"), Buffer.alloc(0));

    // Hard-linked files -> same inode, excluded from duplicates
    await fs.link(hardLinkSource, path.join(p1, "node_modules", "pkg", "linked.bin"));
    await fs.link(hardLinkSource, path.join(p2, "node_modules", "pkg", "linked.bin"));

    // Sensitive .env files -> never hashed even if identical and large
    await fs.writeFile(path.join(p1, "node_modules", ".env"), payloadIdentical);
    await fs.writeFile(path.join(p2, "node_modules", ".env"), payloadIdentical);

    const projects = [makeProjectStub("app-a", p1), makeProjectStub("app-b", p2)];

    const quick = await analyzeDuplicateFiles(projects, { mode: "quick", minFileBytes: 1024n });
    expect(quick.zeroLengthSkipped).toBeGreaterThanOrEqual(2);
    expect(quick.hardLinkedIdentitiesDeduplicated).toBeGreaterThanOrEqual(1);
    expect(quick.filesHashed).toBe(0);

    const standard = await analyzeDuplicateFiles(projects, {
      mode: "standard",
      minFileBytes: 1024n,
    });
    expect(standard.groups).toHaveLength(1);
    expect(standard.groups[0]?.verificationLevel).toBe("hash-matched");
    expect(standard.groups[0]?.estimatedDuplicateLogicalBytes).toBe("8192");

    const deep = await analyzeDuplicateFiles(projects, { mode: "deep", minFileBytes: 1024n });
    expect(deep.groups).toHaveLength(1);
    expect(deep.groups[0]?.verificationLevel).toBe("byte-verified");
    expect(deep.filesByteVerified).toBe(2);
  });

  it("detects package content mismatches, nested node_modules boundaries, and Yarn PnP without executing scripts", async () => {
    const root = await makeTempDir();
    const p1 = path.join(root, "proj-1");
    const p2 = path.join(root, "proj-2");
    const pnpProj = path.join(root, "proj-pnp");
    const canary = path.join(root, "pnp-executed.txt");

    // Two copies of fake-pkg@1.0.0 with DIFFERENT JS code -> content mismatch!
    await fs.mkdir(path.join(p1, "node_modules", "fake-pkg", "node_modules", "inner"), {
      recursive: true,
    });
    await fs.mkdir(path.join(p2, "node_modules", "fake-pkg"), { recursive: true });
    await fs.mkdir(pnpProj, { recursive: true });

    await fs.writeFile(
      path.join(p1, "node_modules", "fake-pkg", "package.json"),
      JSON.stringify({ name: "fake-pkg", version: "1.0.0" }),
    );
    await fs.writeFile(
      path.join(p1, "node_modules", "fake-pkg", "index.js"),
      "module.exports = 1;",
    );
    await fs.writeFile(
      path.join(p1, "node_modules", "fake-pkg", "node_modules", "inner", "package.json"),
      JSON.stringify({ name: "inner", version: "2.0.0" }),
    );
    await fs.writeFile(
      path.join(p1, "node_modules", "fake-pkg", "node_modules", "inner", "big.js"),
      Buffer.alloc(10_000, 0x55),
    );

    await fs.writeFile(
      path.join(p2, "node_modules", "fake-pkg", "package.json"),
      JSON.stringify({ name: "fake-pkg", version: "1.0.0" }),
    );
    await fs.writeFile(
      path.join(p2, "node_modules", "fake-pkg", "index.js"),
      "module.exports = 999;",
    );

    // Yarn .pnp.cjs containing side-effect if ever loaded
    await fs.writeFile(
      path.join(pnpProj, ".pnp.cjs"),
      `require("node:fs").writeFileSync(${JSON.stringify(canary)}, "EXECUTED");`,
    );

    const { report, instances } = await analyzeInstalledPackagesDetailed([
      makeProjectStub("p1", p1),
      makeProjectStub("p2", p2),
      makeProjectStub("pnp", pnpProj, "yarn"),
    ]);

    expect(instances).toHaveLength(3); // 2 fake-pkg + 1 nested inner
    const fakeGroup = report.duplicateVersionGroups.find((g) => g.name === "fake-pkg");
    expect(fakeGroup?.hasContentMismatch).toBe(true);
    expect(fakeGroup?.estimatedRedundantLogicalBytes).toBe("0");
    // Ensure parent fake-pkg boundary did NOT include 10,000 byte nested inner package
    const p1Fake = fakeGroup?.instances.find((i) => i.projectId === "p1");
    expect(Number(p1Fake?.logicalBytes)).toBeLessThan(1000);

    // Yarn PnP flagged & never executed
    expect(report.unsupportedLayouts).toHaveLength(1);
    expect(report.unsupportedLayouts[0]?.layout).toBe("yarn-pnp");
    await expect(fs.stat(canary)).rejects.toThrow();
  });
});
