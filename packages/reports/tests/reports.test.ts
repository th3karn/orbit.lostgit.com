import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  ORBIT_PHASE2_REPORT_SCHEMA_VERSION,
  ORBIT_REPORT_SCHEMA_VERSION,
  OrbitAnalysisBundleSchema,
  type OrbitAnalysisBundle,
} from "@orbit/types";
import {
  escapeCsvCell,
  formatAnalysisCsv,
  formatAnalysisHtml,
  formatAnalysisJson,
  redactAnalysisBundle,
  writeReportFileSafely,
} from "../src/index.js";

const tempDirs: string[] = [];

async function makeTempDir(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "orbit-reports-p2-"));
  tempDirs.push(dir);
  return dir;
}

function makeReportFixture(): OrbitAnalysisBundle {
  return {
    schemaVersion: ORBIT_PHASE2_REPORT_SCHEMA_VERSION,
    phase1SchemaVersion: ORBIT_REPORT_SCHEMA_VERSION,
    generatedAt: "2026-06-01T00:00:00.000Z",
    rootPath: "/Users/alice/dev/projects",
    mode: "deep",
    redactedPaths: false,
    methodology: ["Strict escaping test <script>alert(1)</script>"],
    projects: [
      {
        id: "p1",
        name: "=cmd|'/C calc'!A0<script>alert(1)</script>",
        path: "/Users/alice/dev/projects/evil-app",
        canonicalPath: "/Users/alice/dev/projects/evil-app",
        projectType: "application",
        status: "active",
        frameworks: ["Next.js"],
        packageManager: "pnpm",
        declaredPackageManager: null,
        lockfilePaths: ["/Users/alice/dev/projects/evil-app/pnpm-lock.yaml"],
        dependencyCount: 1,
        devDependencyCount: 0,
        nodeEngines: null,
        hasNodeModules: true,
        logicalDependencyBytes: 2048,
        logicalCacheBytes: 1024,
        logicalBuildBytes: 0,
        physicalSizeBytes: null,
        physicalSizeStatus: "unavailable",
        physicalSizeNote: null,
        directories: [],
        lastModifiedAt: "2026-05-30T00:00:00.000Z",
        hasGitRepository: true,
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
      },
    ],
    storageReport: {
      schemaVersion: ORBIT_REPORT_SCHEMA_VERSION,
      rootPath: "/Users/alice/dev/projects",
      generatedAt: "2026-06-01T00:00:00.000Z",
      totalProjects: 1,
      activeProjects: 1,
      missingDependencyProjects: 0,
      logicalTotalBytes: 3072,
      logicalDependencyBytes: 2048,
      logicalCacheBytes: 1024,
      logicalBuildBytes: 0,
      uniqueContentEstimateBytes: 3072,
      allocatedPhysicalBytes: null,
      potentiallyReclaimableBytes: 1024,
      confirmedRecoveredBytes: 0,
      sharedFileCount: 0,
      deduplicatedIdentityCount: 0,
      physicalMeasurementStatus: "unavailable",
      limitations: [],
    },
    measurements: {
      logicalStorage: { bytes: "3072", quality: "exact", method: "test", limitations: [] },
      uniqueIdentityStorage: {
        bytes: "3072",
        quality: "filesystem-reported",
        method: "test",
        limitations: [],
      },
      allocatedStorage: { bytes: null, quality: "unavailable", method: "test", limitations: [] },
      sharedIdentityStorage: { bytes: "0", quality: "exact", method: "test", limitations: [] },
      duplicateContentStorage: { bytes: "0", quality: "exact", method: "test", limitations: [] },
      estimatedOptimizationOpportunity: {
        bytes: "1024",
        quality: "estimated",
        method: "test",
        limitations: [],
      },
      confirmedRecoveredStorage: { bytes: "0", quality: "exact", method: "test", limitations: [] },
    },
    identitySummary: {
      uniqueIdentityCount: 2,
      hardLinkedIdentityCount: 0,
      observedHardLinkEntries: 0,
      sharedAcrossProjectsCount: 0,
      sharedLogicalBytes: "0",
      possibleExternalReferenceCount: 0,
      unsupportedIdentityCount: 0,
    },
    duplicates: {
      mode: "deep",
      minFileBytes: "1024",
      candidatesEnumerated: 2,
      zeroLengthSkipped: 0,
      hardLinkedIdentitiesDeduplicated: 0,
      sizeCandidateGroups: 0,
      filesHashed: 0,
      filesByteVerified: 0,
      unstableFilesSkipped: 0,
      groups: [],
      totalDuplicateLogicalBytes: "0",
      warnings: [],
    },
    packages: {
      totalPackageInstances: 0,
      distinctPackageNames: 0,
      duplicateVersionGroups: [],
      multiVersionPackages: [],
      unsupportedLayouts: [],
      totalRedundantPackageLogicalBytes: "0",
    },
    stores: [],
    inactivity: [],
    recommendations: [],
    incrementalStats: {
      mode: "no-index",
      filesObserved: 2,
      filesNewlyIndexed: 0,
      filesChanged: 0,
      filesReusedFromIndex: 0,
      filesRequiringHashing: 0,
      filesVerified: 0,
      entriesSkipped: 0,
      indexHits: 0,
      indexMisses: 0,
      elapsedMs: 1,
    },
    history: [],
    diagnostics: [],
  };
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const d = tempDirs.pop();
    if (d) await fs.rm(d, { recursive: true, force: true });
  }
});

describe("Phase 02 Reports, Redaction, Security Escaping & Safe Writes", () => {
  it("neutralizes CSV formula injection and HTML XSS scripts", () => {
    const bundle = makeReportFixture();
    expect(escapeCsvCell("=SUM(A1)")).toBe('"\'=SUM(A1)"');
    expect(escapeCsvCell("+1+1")).toBe('"\'+1+1"');
    expect(escapeCsvCell("-2+3")).toBe('"\'-2+3"');
    expect(escapeCsvCell("@cmd")).toBe('"\'@cmd"');

    const csv = formatAnalysisCsv(bundle, { redactPaths: true, section: "projects" });
    expect(csv).toContain("\"'=cmd");
    expect(csv).toContain("<root>/evil-app");
    expect(csv).not.toContain("/Users/alice/");

    const html = formatAnalysisHtml(bundle, { redactPaths: true });
    expect(html).not.toContain("<script>alert(1)</script>");
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(html).toContain("Content-Security-Policy");
  });

  it("redacts paths losslessly without mutating source bundle and validates JSON", () => {
    const original = makeReportFixture();
    const redacted = redactAnalysisBundle(original);
    expect(redacted.redactedPaths).toBe(true);
    expect(original.redactedPaths).toBe(false);
    expect(redacted.projects[0]?.path).toBe("<root>/evil-app");

    const jsonText = formatAnalysisJson(original, { redactPaths: true });
    const parsed = OrbitAnalysisBundleSchema.parse(JSON.parse(jsonText));
    expect(parsed.redactedPaths).toBe(true);
  });

  it("writes files atomically, prevents silent overwrites, and refuses symlink destinations", async () => {
    const dir = await makeTempDir();
    const reportPath = path.join(dir, "out.json");
    await writeReportFileSafely(reportPath, "{}");
    await expect(writeReportFileSafely(reportPath, "{}")).rejects.toThrow(/already exists/i);
    await writeReportFileSafely(reportPath, '{"ok":true}', { overwrite: true });
    expect(await fs.readFile(reportPath, "utf8")).toBe('{"ok":true}');

    const target = path.join(dir, "target.txt");
    const sym = path.join(dir, "sym.txt");
    await fs.writeFile(target, "keep");
    let symCreated = true;
    try {
      await fs.symlink(target, sym);
    } catch {
      symCreated = false;
    }
    if (symCreated) {
      await expect(writeReportFileSafely(sym, "hack", { overwrite: true })).rejects.toThrow(
        /symbolic link/i,
      );
      expect(await fs.readFile(target, "utf8")).toBe("keep");
    }
  });
});
