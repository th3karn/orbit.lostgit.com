import { describe, expect, it } from "vitest";
import type { DuplicatePackagesReport, InstalledPackageInstance, Project } from "@orbit/types";
import { buildDependencyMatrix } from "../src/index.js";

function makeProj(
  id: string,
  framework: Project["frameworks"][number],
  pm: Project["packageManager"],
): Project {
  return {
    id,
    name: id,
    path: `/tmp/${id}`,
    projectType: "application",
    status: "active",
    frameworks: [framework],
    packageManager: pm,
    declaredPackageManager: null,
    lockfilePaths: [],
    dependencyCount: 2,
    devDependencyCount: 0,
    nodeEngines: null,
    hasNodeModules: true,
    logicalDependencyBytes: 10000,
    logicalCacheBytes: 0,
    logicalBuildBytes: 0,
    physicalSizeBytes: null,
    physicalSizeStatus: "unavailable",
    physicalSizeNote: null,
    directories: [],
    lastModifiedAt: null,
    hasGitRepository: false,
    workspaceMembership: {
      isWorkspaceRoot: false,
      isWorkspaceMember: false,
      rootProjectId: null,
      rootPath: null,
      workspacePatterns: [],
    },
    scannedAt: "2026-06-01T00:00:00.000Z",
    scanCompleteness: "complete",
    warnings: [],
  };
}

function makeInst(
  name: string,
  version: string,
  projectId: string,
  pm: Project["packageManager"],
  bytes: string,
): InstalledPackageInstance {
  return {
    instanceId: `${projectId}:${name}@${version}`,
    name,
    version,
    location: `/tmp/${projectId}/node_modules/${name}`,
    layout: pm === "pnpm" ? "pnpm-virtual-store" : "npm-flat",
    projectId,
    projectName: projectId,
    packageManager: pm,
    logicalBytes: bytes,
    uniqueObservedBytes: bytes,
    allocatedBytes: null,
    manifestPath: null,
    hasNativeBinaries: false,
    hasGeneratedArtifacts: false,
    hasPlatformConstraints: false,
    isIncompleteMetadata: false,
    contentFingerprintSha256: "abc",
    completeness: "complete",
  };
}

describe("Cross-Project Dependency Matrix", () => {
  it("aggregates installed and declared packages and supports framework, PM, and duplicate filters", () => {
    const p1 = makeProj("web-app", "Next.js", "npm");
    const p2 = makeProj("api-app", "Express", "pnpm");
    const instances = [
      makeInst("zod", "4.3.5", "web-app", "npm", "50000"),
      makeInst("zod", "4.3.5", "api-app", "pnpm", "50000"),
      makeInst("express", "5.1.0", "api-app", "pnpm", "120000"),
    ];
    const report: DuplicatePackagesReport = {
      totalPackageInstances: 3,
      distinctPackageNames: 2,
      duplicateVersionGroups: [],
      multiVersionPackages: [],
      unsupportedLayouts: [],
      totalRedundantPackageLogicalBytes: "50000",
    };

    const all = buildDependencyMatrix({
      projects: [p1, p2],
      packagesReport: report,
      installedInstances: instances,
    });
    expect(all.totalMatchingPackages).toBe(2);

    const onlyNext = buildDependencyMatrix(
      { projects: [p1, p2], packagesReport: report, installedInstances: instances },
      { framework: "Next.js" },
    );
    expect(onlyNext.totalMatchingPackages).toBe(1);
    expect(onlyNext.rows[0]?.packageName).toBe("zod");

    const onlyDup = buildDependencyMatrix(
      { projects: [p1, p2], packagesReport: report, installedInstances: instances },
      { duplicatesOnly: true },
    );
    expect(onlyDup.totalMatchingPackages).toBe(1);
    expect(onlyDup.rows[0]?.instanceCount).toBe(2);
    expect(onlyDup.rows[0]?.totalLogicalBytes).toBe("100000");
  });
});
