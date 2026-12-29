import crypto from "node:crypto";
import path from "node:path";
import { ORBIT_STORAGE_TARGETS } from "@orbit/config";
import { assessProjectPathProtection } from "@orbit/policies";
import { measureDirectoryUsage, readFilesystemIdentity } from "@orbit/storage";
import type {
  ClassifiedCleanupCandidate,
  CleanupClassificationCategory,
  CleanupRiskLevel,
  MaintenancePolicyConfig,
  Project,
  ProjectProtectionRecord,
  RecoveryStrategy,
} from "@orbit/types";
import { validateCandidateContainment } from "../validation/containment.js";

export interface ClassificationFilterOptions {
  includeDependencies?: boolean | undefined;
  includeCaches?: boolean | undefined;
  includeBuildOutputs?: boolean | undefined;
  specificRelativePaths?: readonly string[] | undefined;
  recoveryStrategy?: RecoveryStrategy | undefined;
}

const TARGET_SPECS_MAP = new Map(ORBIT_STORAGE_TARGETS.map((s) => [s.name, s]));

function classifyDirectorySemantics(params: {
  relativePath: string;
  project: Project;
  allProjects: readonly Project[];
  options: ClassificationFilterOptions;
  policy: MaintenancePolicyConfig;
}): {
  category: CleanupClassificationCategory;
  risk: CleanupRiskLevel;
  eligible: boolean;
  blockedReason: string | null;
  evidence: string[];
  warnings: string[];
} {
  const relPosix = params.relativePath.replace(/\\/g, "/").replace(/^\/+/, "");
  const evidence: string[] = [];
  const warnings: string[] = [];
  const proj = params.project;

  // Global/store directories excluded in Phase 03
  if (
    relPosix === ".pnpm-store" ||
    relPosix.includes("_cacache") ||
    relPosix === "node_modules/.pnpm"
  ) {
    return {
      category: "package-store",
      risk: "BLOCKED",
      eligible: false,
      blockedReason:
        "Package manager global/virtual stores are excluded from direct Phase 03 cleanup.",
      evidence: ["Detected package manager store structure"],
      warnings: [],
    };
  }

  // Category A: Dependencies (`node_modules`)
  if (relPosix === "node_modules") {
    if (params.options.includeDependencies === false) {
      return {
        category: "dependencies",
        risk: "BLOCKED",
        eligible: false,
        blockedReason: "Dependency cleanup was excluded by user selection (--caches-only).",
        evidence: ["Found project node_modules"],
        warnings: [],
      };
    }

    if (proj.status === "malformed-manifest") {
      return {
        category: "dependencies",
        risk: "BLOCKED",
        eligible: false,
        blockedReason:
          "Project has malformed or unreadable package.json; cannot safely plan dependency cleanup.",
        evidence: proj.warnings,
        warnings: [],
      };
    }
    if (proj.status === "conflicting-lockfiles") {
      return {
        category: "dependencies",
        risk: "BLOCKED",
        eligible: false,
        blockedReason:
          "Conflicting package manager lockfiles exist; resolve canonical lockfile first.",
        evidence: proj.warnings,
        warnings: [],
      };
    }
    if (params.policy.requireLockfileForDependencyCleanup && proj.lockfilePaths.length === 0) {
      return {
        category: "dependencies",
        risk: "BLOCKED",
        eligible: false,
        blockedReason:
          "Missing lockfile blocks default dependency cleanup to protect reproducible restoration.",
        evidence: ["Zero lockfiles present"],
        warnings: [],
      };
    }
    if (proj.packageManager === "unknown") {
      return {
        category: "dependencies",
        risk: "BLOCKED",
        eligible: false,
        blockedReason: "Package manager could not be determined reliably.",
        evidence: [],
        warnings: [],
      };
    }

    // Check workspace ownership
    if (proj.workspaceMembership.isWorkspaceRoot) {
      const members = params.allProjects.filter(
        (m) => m.workspaceMembership.rootProjectId === proj.id,
      );
      if (members.length > 0) {
        warnings.push(
          `Workspace root hosts dependencies shared across ${members.length} member package(s); removing root node_modules affects all workspace members.`,
        );
      }
    }
    if (proj.workspaceMembership.isWorkspaceMember) {
      warnings.push("Project is a workspace member; verify root workspace installation state.");
    }

    evidence.push(`Verified package manager: ${proj.packageManager}`);
    evidence.push(`Lockfile verified: ${path.basename(proj.lockfilePaths[0] ?? "")}`);
    return {
      category: "dependencies",
      risk: proj.workspaceMembership.isWorkspaceRoot ? "REVIEW_REQUIRED" : "LOW_RISK",
      eligible: true,
      blockedReason: null,
      evidence,
      warnings,
    };
  }

  // Category B: Framework & bundler caches
  if (
    relPosix === ".next/cache" ||
    relPosix === ".turbo" ||
    relPosix === ".parcel-cache" ||
    relPosix === ".vite" ||
    relPosix === "node_modules/.cache"
  ) {
    if (params.options.includeCaches === false) {
      return {
        category: "framework-cache",
        risk: "BLOCKED",
        eligible: false,
        blockedReason: "Cache cleanup excluded by user selection (--dependencies-only).",
        evidence: [],
        warnings: [],
      };
    }

    const hasNextEvidence = proj.frameworks.includes("Next.js");
    const hasViteEvidence = proj.frameworks.includes("Vite");

    if (relPosix === ".next/cache" && !hasNextEvidence) {
      return {
        category: "framework-cache",
        risk: "REVIEW_REQUIRED",
        eligible: false,
        blockedReason: "Directory .next/cache exists without verified Next.js framework evidence.",
        evidence: [],
        warnings: [],
      };
    }
    if (relPosix === ".vite" && !hasViteEvidence) {
      return {
        category: "framework-cache",
        risk: "REVIEW_REQUIRED",
        eligible: false,
        blockedReason: "Directory .vite exists without verified Vite framework evidence.",
        evidence: [],
        warnings: [],
      };
    }

    evidence.push(`Verified regenerable cache target (${relPosix})`);
    return {
      category: "framework-cache",
      risk: "LOW_RISK",
      eligible: true,
      blockedReason: null,
      evidence,
      warnings,
    };
  }

  // Generic `.cache` requires explicit check
  if (relPosix === ".cache") {
    if (params.options.includeCaches === false) {
      return {
        category: "framework-cache",
        risk: "BLOCKED",
        eligible: false,
        blockedReason: "Cache cleanup excluded by user selection.",
        evidence: [],
        warnings: [],
      };
    }
    warnings.push("Generic .cache directory; verify no manually saved assets exist.");
    return {
      category: "framework-cache",
      risk: "REVIEW_REQUIRED",
      eligible: Boolean(
        params.options.specificRelativePaths?.includes(".cache") || params.options.includeCaches,
      ),
      blockedReason: null,
      evidence: ["Detected tooling cache directory .cache"],
      warnings,
    };
  }

  // Category C: Build outputs (.next, dist, build, coverage, .nuxt, .output)
  if (
    relPosix === ".next" ||
    relPosix === "dist" ||
    relPosix === "build" ||
    relPosix === "coverage" ||
    relPosix === ".nuxt" ||
    relPosix === ".output" ||
    relPosix === "out"
  ) {
    if (!params.options.includeBuildOutputs) {
      return {
        category: "build-output",
        risk: "REVIEW_REQUIRED",
        eligible: false,
        blockedReason: `Build output "${relPosix}" requires explicit build-output review selection; generic dist/build folders are excluded by default.`,
        evidence: ["Detected generated/build directory name"],
        warnings: [
          "Verify manually maintained assets do not live inside dist/build before removal.",
        ],
      };
    }

    // Even with opt-in, require framework/project evidence before touching `dist` or `build`
    const hasBuildEvidence =
      (relPosix === ".next" && proj.frameworks.includes("Next.js")) ||
      (relPosix === ".nuxt" && proj.frameworks.includes("Nuxt")) ||
      proj.packageManager !== "unknown";

    if (!hasBuildEvidence) {
      return {
        category: "build-output",
        risk: "UNSUPPORTED",
        eligible: false,
        blockedReason: `No verified project/framework evidence supporting safe removal of "${relPosix}".`,
        evidence: [],
        warnings: [],
      };
    }

    return {
      category: "build-output",
      risk: "REVIEW_REQUIRED",
      eligible: true,
      blockedReason: null,
      evidence: [
        `Detected build output "${relPosix}" in verified ${proj.frameworks.join("/")} project`,
      ],
      warnings: ["Removing compiled build outputs requires rebuilding prior to deploy/publish."],
    };
  }

  return {
    category: "unknown",
    risk: "UNSUPPORTED",
    eligible: false,
    blockedReason: `Unknown directory "${relPosix}" is not eligible for Orbit cleanup.`,
    evidence: [],
    warnings: [],
  };
}

export async function classifyProjectCleanupCandidates(params: {
  project: Project;
  allProjects: readonly Project[];
  protections: readonly ProjectProtectionRecord[];
  policy: MaintenancePolicyConfig;
  options: ClassificationFilterOptions;
}): Promise<ClassifiedCleanupCandidate[]> {
  const { project, protections, policy, options } = params;
  const strategy: RecoveryStrategy =
    options.recoveryStrategy ??
    (policy.defaultStrategy === "same-volume-quarantine"
      ? "same-volume-quarantine"
      : "permanent-delete");

  const candidateRelatives = new Set<string>(
    options.specificRelativePaths ?? [
      "node_modules",
      ".next/cache",
      ".turbo",
      ".parcel-cache",
      ".vite",
      "node_modules/.cache",
      ".cache",
      ".next",
      "dist",
      "build",
      "coverage",
    ],
  );

  // Avoid scheduling node_modules/.cache alongside parent node_modules when both would be eligible
  const includeTopDeps = options.includeDependencies !== false;
  const rootId = await readFilesystemIdentity(project.path);

  const results: ClassifiedCleanupCandidate[] = [];
  for (const rel of candidateRelatives) {
    const relNorm = rel.replace(/\\/g, "/");
    if (includeTopDeps && relNorm === "node_modules/.cache") {
      // Inspect whether top node_modules will cover it; evaluate separately only if cache-only or parent ineligible
      const parentWillRun =
        project.hasNodeModules && project.lockfilePaths.length > 0 && project.status === "active";
      if (parentWillRun) continue;
    }
    if (
      options.includeBuildOutputs &&
      relNorm === ".next/cache" &&
      candidateRelatives.has(".next")
    ) {
      continue;
    }

    const fullPath = path.resolve(project.path, ...relNorm.split("/"));
    const live = await readFilesystemIdentity(fullPath);
    if (!live.exists) {
      continue;
    }

    // 1. Absolute defense-in-depth protection rules
    const protection = assessProjectPathProtection({
      projectId: project.id,
      projectRootPath: project.path,
      canonicalProjectRootPath: project.canonicalPath ?? project.path,
      relativePath: relNorm,
      targetPath: fullPath,
      protections,
      policyProtectedPaths: policy.protectedPaths,
    });

    if (protection.protected) {
      results.push({
        candidateId: `cand_${crypto.createHash("sha256").update(`${project.id}:${relNorm}`).digest("hex").slice(0, 12)}`,
        projectId: project.id,
        projectName: project.name,
        projectRootPath: project.path,
        projectRootIdentity: rootId.identityKey,
        relativePath: relNorm,
        targetPath: fullPath,
        candidateIdentity: live.identityKey,
        volumeId: live.volumeId,
        category: "protected-content",
        risk: "PROTECTED",
        eligible: false,
        recoveryStrategy: "blocked-no-op",
        logicalBytes: "0",
        allocatedBytes: null,
        estimatedReclaimableBytes: null,
        blockedReason: protection.reason,
        evidence: [],
        warnings: [],
      });
      continue;
    }

    // 2. Containment check (prevents symlink/junction traversal & cross-volume escape)
    const containment = await validateCandidateContainment({
      projectRootPath: project.path,
      relativePath: relNorm,
    });

    if (!containment.valid) {
      results.push({
        candidateId: `cand_${crypto.createHash("sha256").update(`${project.id}:${relNorm}`).digest("hex").slice(0, 12)}`,
        projectId: project.id,
        projectName: project.name,
        projectRootPath: project.path,
        projectRootIdentity: rootId.identityKey,
        relativePath: relNorm,
        targetPath: fullPath,
        candidateIdentity: live.identityKey,
        volumeId: live.volumeId,
        category: "unknown",
        risk: "BLOCKED",
        eligible: false,
        recoveryStrategy: "blocked-no-op",
        logicalBytes: "0",
        allocatedBytes: null,
        estimatedReclaimableBytes: null,
        blockedReason: containment.reason,
        evidence: [],
        warnings: [],
      });
      continue;
    }

    // 3. Measure directory bytes cleanly (using existing scanned dir or targeted sub-directory usage)
    const existingDirUsage = project.directories.find(
      (d) => d.name === relNorm || path.resolve(d.path) === fullPath,
    );
    let logicalBytesStr = "0";
    let allocatedBytesStr: string | null = null;
    let reclaimableBytesStr: string | null = null;

    if (existingDirUsage && existingDirUsage.logicalBytes !== null) {
      logicalBytesStr = String(existingDirUsage.logicalBytes);
      allocatedBytesStr =
        existingDirUsage.allocatedPhysicalBytes !== null
          ? String(existingDirUsage.allocatedPhysicalBytes)
          : null;
      reclaimableBytesStr =
        existingDirUsage.potentiallyReclaimableBytes !== null
          ? String(existingDirUsage.potentiallyReclaimableBytes)
          : null;
    } else {
      const spec = TARGET_SPECS_MAP.get(path.basename(relNorm)) ?? {
        name: relNorm,
        category: relNorm === "node_modules" ? ("dependencies" as const) : ("cache" as const),
        regenerable: true,
        description: "Cleanup candidate",
      };
      const measured = await measureDirectoryUsage(fullPath, spec, { projectId: project.id });
      logicalBytesStr = String(measured.logicalBytes ?? 0);
      allocatedBytesStr =
        measured.allocatedPhysicalBytes !== null ? String(measured.allocatedPhysicalBytes) : null;
      reclaimableBytesStr =
        measured.potentiallyReclaimableBytes !== null
          ? String(measured.potentiallyReclaimableBytes)
          : null;
    }

    const sem = classifyDirectorySemantics({
      relativePath: relNorm,
      project,
      allProjects: params.allProjects,
      options,
      policy,
    });

    results.push({
      candidateId: `cand_${crypto.createHash("sha256").update(`${project.id}:${relNorm}`).digest("hex").slice(0, 12)}`,
      projectId: project.id,
      projectName: project.name,
      projectRootPath: containment.canonicalRoot ?? project.path,
      projectRootIdentity: containment.rootIdentity,
      relativePath: relNorm,
      targetPath: containment.resolvedTarget ?? fullPath,
      candidateIdentity: containment.targetIdentity,
      volumeId: containment.volumeId,
      category: sem.category,
      risk: sem.risk,
      eligible: sem.eligible,
      recoveryStrategy: sem.eligible ? strategy : "blocked-no-op",
      logicalBytes: logicalBytesStr,
      allocatedBytes: allocatedBytesStr,
      estimatedReclaimableBytes: reclaimableBytesStr,
      blockedReason: sem.blockedReason,
      evidence: sem.evidence,
      warnings: sem.warnings,
    });
  }

  return results;
}
