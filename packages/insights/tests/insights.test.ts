import { describe, expect, it } from "vitest";
import type { Project, SevenMeasurementsReport } from "@orbit/types";
import {
  assessProjectInactivity,
  computeOverlapAdjustedOpportunityTotal,
  generateStorageRecommendations,
} from "../src/index.js";

function makeProject(
  id: string,
  lastModifiedAt: string | null,
  depBytes: number,
  cacheBytes: number,
): Project {
  return {
    id,
    name: id,
    path: `/tmp/${id}`,
    projectType: "application",
    status: "active",
    frameworks: ["Next.js"],
    packageManager: "npm",
    declaredPackageManager: null,
    lockfilePaths: ["/tmp/a/package-lock.json", "/tmp/a/yarn.lock"],
    dependencyCount: 5,
    devDependencyCount: 2,
    nodeEngines: null,
    hasNodeModules: depBytes > 0,
    logicalDependencyBytes: depBytes,
    logicalCacheBytes: cacheBytes,
    logicalBuildBytes: 0,
    physicalSizeBytes: null,
    physicalSizeStatus: "unavailable",
    physicalSizeNote: null,
    directories: [],
    lastModifiedAt,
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
    warnings: ["Multiple lockfiles"],
  };
}

describe("Phase 02 Inactivity & Overlap-Aware Recommendations", () => {
  it("classifies inactivity brackets deterministically and flags missing/future timestamps", () => {
    const now = new Date("2026-06-01T00:00:00.000Z");
    expect(
      assessProjectInactivity(makeProject("a", "2026-05-29T00:00:00.000Z", 0, 0), { now }).category,
    ).toBe("active-candidate");
    expect(
      assessProjectInactivity(makeProject("b", "2026-05-12T00:00:00.000Z", 0, 0), { now }).category,
    ).toBe("recently-modified");
    expect(
      assessProjectInactivity(makeProject("c", "2026-04-15T00:00:00.000Z", 0, 0), { now }).category,
    ).toBe("potentially-inactive");
    expect(
      assessProjectInactivity(makeProject("d", "2026-03-20T00:00:00.000Z", 0, 0), { now }).category,
    ).toBe("inactive-candidate");
    expect(
      assessProjectInactivity(makeProject("e", "2025-12-01T00:00:00.000Z", 0, 0), { now }).category,
    ).toBe("long-term-inactive-candidate");
    expect(assessProjectInactivity(makeProject("f", null, 0, 0), { now }).category).toBe("unknown");
  });

  it("caps overlap-adjusted opportunity strictly within total dependency + cache bytes", () => {
    const proj1 = makeProject("old-app", "2025-12-01T00:00:00.000Z", 10_000_000, 2_000_000);
    const proj2 = makeProject("old-api", "2025-12-01T00:00:00.000Z", 10_000_000, 0);
    const inactivity = [
      assessProjectInactivity(proj1, { now: new Date("2026-06-01T00:00:00.000Z") }),
      assessProjectInactivity(proj2, { now: new Date("2026-06-01T00:00:00.000Z") }),
    ];
    const measurements: SevenMeasurementsReport = {
      logicalStorage: { bytes: "22000000", quality: "exact", method: "test", limitations: [] },
      uniqueIdentityStorage: {
        bytes: "22000000",
        quality: "exact",
        method: "test",
        limitations: [],
      },
      allocatedStorage: { bytes: null, quality: "unavailable", method: "test", limitations: [] },
      sharedIdentityStorage: { bytes: "0", quality: "exact", method: "test", limitations: [] },
      duplicateContentStorage: {
        bytes: "5000000",
        quality: "exact",
        method: "test",
        limitations: [],
      },
      estimatedOptimizationOpportunity: {
        bytes: "0",
        quality: "estimated",
        method: "test",
        limitations: [],
      },
      confirmedRecoveredStorage: { bytes: "0", quality: "exact", method: "test", limitations: [] },
    };

    const recs = generateStorageRecommendations({
      projects: [proj1, proj2],
      measurements,
      identitySummary: {
        uniqueIdentityCount: 10,
        hardLinkedIdentityCount: 0,
        observedHardLinkEntries: 0,
        sharedAcrossProjectsCount: 0,
        sharedLogicalBytes: "0",
        possibleExternalReferenceCount: 0,
        unsupportedIdentityCount: 0,
      },
      duplicates: {
        mode: "standard",
        minFileBytes: "1024",
        candidatesEnumerated: 10,
        zeroLengthSkipped: 0,
        hardLinkedIdentitiesDeduplicated: 0,
        sizeCandidateGroups: 1,
        filesHashed: 2,
        filesByteVerified: 0,
        unstableFilesSkipped: 0,
        groups: [],
        totalDuplicateLogicalBytes: "5000000",
        warnings: [],
      },
      packages: {
        totalPackageInstances: 2,
        distinctPackageNames: 1,
        duplicateVersionGroups: [
          {
            name: "react",
            version: "19.0.0",
            instanceCount: 2,
            distinctContentGroupCount: 1,
            hasContentMismatch: false,
            sharedIdentityCount: 0,
            hasNativeBinaries: false,
            totalLogicalBytes: "10000000",
            estimatedRedundantLogicalBytes: "5000000",
            referencingProjectIds: ["old-app", "old-api"],
            instances: [],
            notes: [],
          },
        ],
        multiVersionPackages: [],
        unsupportedLayouts: [],
        totalRedundantPackageLogicalBytes: "5000000",
      },
      stores: [],
      inactivity,
    });

    const totalAdjusted = computeOverlapAdjustedOpportunityTotal(recs);
    // Total logical bytes across proj1 + proj2 = 22,000,000; overlap-adjusted must never exceed it!
    expect(totalAdjusted).toBeLessThanOrEqual(22_000_000n);
    expect(totalAdjusted).toBeGreaterThan(0n);
  });
});
