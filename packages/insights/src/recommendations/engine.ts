import crypto from "node:crypto";
import { formatBytes, formatNullableBytes } from "@orbit/storage";
import type {
  DuplicateFilesReport,
  DuplicatePackagesReport,
  FileIdentitySummary,
  PackageStoreInfo,
  Project,
  ProjectInactivityAssessment,
  SevenMeasurementsReport,
  StorageRecommendation,
} from "@orbit/types";
import { parseBigIntBytes } from "@orbit/types";

export interface GenerateRecommendationsInput {
  projects: readonly Project[];
  measurements: SevenMeasurementsReport;
  identitySummary: FileIdentitySummary;
  duplicates: DuplicateFilesReport;
  packages: DuplicatePackagesReport;
  stores: readonly PackageStoreInfo[];
  inactivity: readonly ProjectInactivityAssessment[];
  /** Minimum bytes for directory-level recommendations (defaults to 1 MiB for clarity). */
  minDirectoryThresholdBytes?: bigint | undefined;
}

function stableRecId(seed: string): string {
  return `rec_${crypto.createHash("sha256").update(seed).digest("hex").slice(0, 12)}`;
}

/**
 * Produces explainable, non-destructive, overlap-aware storage intelligence recommendations.
 * Never subtracts summed logical folder sizes to claim guaranteed disk savings, and caps
 * overlap-adjusted estimates cleanly against per-project category totals.
 */
export function generateStorageRecommendations(
  input: GenerateRecommendationsInput,
): StorageRecommendation[] {
  const recommendations: StorageRecommendation[] = [];
  const physicalAvailable =
    input.measurements.allocatedStorage.quality === "filesystem-reported" ||
    input.measurements.allocatedStorage.quality === "exact";
  const minThreshold = input.minDirectoryThresholdBytes ?? 1_048_576n; // 1 MiB default

  const inactivityByProject = new Map<string, ProjectInactivityAssessment>();
  for (const assessment of input.inactivity) {
    inactivityByProject.set(assessment.projectId, assessment);
  }

  // Remaining unclaimed logical bytes per project category so overlapping recommendations do not double-count.
  const remainingDepsBudget = new Map<string, bigint>();
  const remainingCacheBudget = new Map<string, bigint>();
  const remainingBuildBudget = new Map<string, bigint>();
  for (const proj of input.projects) {
    remainingDepsBudget.set(proj.id, BigInt(Math.max(0, proj.logicalDependencyBytes ?? 0)));
    remainingCacheBudget.set(proj.id, BigInt(Math.max(0, proj.logicalCacheBytes ?? 0)));
    remainingBuildBudget.set(proj.id, BigInt(Math.max(0, proj.logicalBuildBytes ?? 0)));
  }

  const claimBudget = (
    budgetMap: Map<string, bigint>,
    projectIds: readonly string[],
    rawBytes: bigint,
  ): bigint => {
    if (rawBytes <= 0n || projectIds.length === 0) return 0n;
    let totalRemaining = 0n;
    for (const id of projectIds) {
      totalRemaining += budgetMap.get(id) ?? 0n;
    }
    const granted = rawBytes <= totalRemaining ? rawBytes : totalRemaining;
    let toDeduct = granted;
    for (const id of projectIds) {
      if (toDeduct <= 0n) break;
      const avail = budgetMap.get(id) ?? 0n;
      const take = avail <= toDeduct ? avail : toDeduct;
      budgetMap.set(id, avail - take);
      toDeduct -= take;
    }
    return granted;
  };

  // 1. Existing shared utilization (informational, 0 overlap-adjusted opportunity)
  if (input.identitySummary.hardLinkedIdentityCount > 0) {
    recommendations.push({
      id: stableRecId("existing-shared-utilization"),
      category: "existing-shared-utilization",
      title: `Hard-link sharing already active across ${input.identitySummary.hardLinkedIdentityCount} file identities`,
      description: `Observed ${input.identitySummary.observedHardLinkEntries} hard-linked directory entries (${input.identitySummary.sharedAcrossProjectsCount} identities shared across multiple projects) representing ${formatBytes(parseBigIntBytes(input.identitySummary.sharedLogicalBytes))} of shared logical content.`,
      evidence: [
        `${input.identitySummary.hardLinkedIdentityCount} unique file identities have nlink > 1 or multiple observed paths`,
        `${input.identitySummary.possibleExternalReferenceCount} identities have higher filesystem nlink than local observations (e.g., linked to a global pnpm store)`,
      ],
      affectedProjectIds: [],
      affectedPaths: [],
      confidence: "high",
      risk: "informational",
      estimatedLogicalOpportunityBytes: "0",
      overlapAdjustedLogicalOpportunityBytes: "0",
      physicalMeasurementAvailable: physicalAvailable,
      prerequisites: ["Already active; preserve existing hard links during future maintenance."],
      suggestedFutureAction: "Keep projects on the same filesystem volume as the package store.",
      limitations: [
        "Hard links cannot span distinct filesystem volumes.",
        "Informational metric only; does not represent additional unrecovered bytes.",
      ],
    });
  }

  // 2. Large inactive dependencies (claim before duplicate/migration recommendations so overlap is honest)
  const inactiveDepProjects = input.projects.filter((p) => {
    const assess = inactivityByProject.get(p.id);
    const depBytes = BigInt(Math.max(0, p.logicalDependencyBytes ?? 0));
    return (
      p.hasNodeModules &&
      depBytes >= minThreshold &&
      (assess?.category === "inactive-candidate" ||
        assess?.category === "long-term-inactive-candidate")
    );
  });

  if (inactiveDepProjects.length > 0) {
    const raw = inactiveDepProjects.reduce(
      (sum, p) => sum + BigInt(Math.max(0, p.logicalDependencyBytes ?? 0)),
      0n,
    );
    const ids = inactiveDepProjects.map((p) => p.id);
    const adjusted = claimBudget(remainingDepsBudget, ids, raw);
    recommendations.push({
      id: stableRecId(`large-inactive-deps:${ids.join(",")}`),
      category: "large-inactive-dependencies",
      title: `Review node_modules in ${inactiveDepProjects.length} inactive project(s)`,
      description: `Projects with no recent source edits hold ${formatBytes(raw)} of installed dependency trees that can typically be restored later from their lockfiles.`,
      evidence: inactiveDepProjects.slice(0, 5).map((p) => {
        const days = inactivityByProject.get(p.id)?.daysSinceObservedSourceActivity;
        return `${p.name}: ${formatNullableBytes(p.logicalDependencyBytes)} (${days ?? "unknown"}d since observed source edit)`;
      }),
      affectedProjectIds: ids,
      affectedPaths: inactiveDepProjects.map((p) => p.path),
      confidence: "high",
      risk: "moderate",
      estimatedLogicalOpportunityBytes: raw.toString(10),
      overlapAdjustedLogicalOpportunityBytes: adjusted.toString(10),
      physicalMeasurementAvailable: physicalAvailable,
      prerequisites: [
        "Verify lockfiles are committed and private registry credentials remain available before future cleanup.",
      ],
      suggestedFutureAction: "Planned Phase 03: orbit sleep <project> (dry-run preview first).",
      limitations: [
        "Source modification timestamps do not guarantee a project is unused by scheduled jobs or local links.",
        "Logical dependency bytes do not guarantee identical physical disk recovery when files are hard-linked.",
      ],
    });
  }

  // 3. Repeated identical package contents across active/non-claimed projects
  const identicalPkgGroups = input.packages.duplicateVersionGroups.filter(
    (g) => !g.hasContentMismatch && parseBigIntBytes(g.estimatedRedundantLogicalBytes) > 0n,
  );
  if (identicalPkgGroups.length > 0) {
    const raw = parseBigIntBytes(input.packages.totalRedundantPackageLogicalBytes);
    const affectedIds = Array.from(
      new Set(identicalPkgGroups.flatMap((g) => g.referencingProjectIds)),
    );
    const adjusted = claimBudget(remainingDepsBudget, affectedIds, raw);
    recommendations.push({
      id: stableRecId("repeated-package-contents"),
      category: "repeated-package-contents",
      title: `${identicalPkgGroups.length} package version(s) installed redundantly with matching content`,
      description: `Multiple copies of identical package versions total ${formatBytes(raw)} in redundant logical content across ${affectedIds.length} project(s).`,
      evidence: identicalPkgGroups
        .slice(0, 5)
        .map(
          (g) =>
            `${g.name}@${g.version}: ${g.instanceCount} copies (${formatBytes(parseBigIntBytes(g.estimatedRedundantLogicalBytes))} redundant logical)`,
        ),
      affectedProjectIds: affectedIds,
      affectedPaths: identicalPkgGroups.slice(0, 5).map((g) => g.instances[0]?.location ?? ""),
      confidence: input.duplicates.mode === "deep" ? "high" : "medium",
      risk: "low",
      estimatedLogicalOpportunityBytes: raw.toString(10),
      overlapAdjustedLogicalOpportunityBytes: adjusted.toString(10),
      physicalMeasurementAvailable: physicalAvailable,
      prerequisites: [
        "Shared content-addressable store support (pnpm) on the same filesystem volume.",
      ],
      suggestedFutureAction:
        "Migrate eligible npm/Yarn projects to pnpm or wait for Phase 04 shared store.",
      limitations: [
        "Contains no content-mismatched packages (excluded automatically for accuracy).",
        "Overlap-adjusted after inactive dependency cleanup claims to prevent double counting.",
      ],
    });
  }

  // 4. Repeated dependency versions (multi-version spread)
  if (input.packages.multiVersionPackages.length > 0) {
    const topSpread = input.packages.multiVersionPackages.slice(0, 5);
    recommendations.push({
      id: stableRecId("repeated-dependency-versions"),
      category: "repeated-dependency-versions",
      title: `${input.packages.multiVersionPackages.length} package(s) span multiple installed versions`,
      description: `Packages such as ${topSpread.map((p) => `${p.name} (${p.distinctVersions.length} versions)`).join(", ")} appear under several semver resolutions across scanned projects.`,
      evidence: topSpread.map(
        (p) =>
          `${p.name}: [${p.distinctVersions.slice(0, 4).join(", ")}] across ${p.projectCount} projects (${formatBytes(parseBigIntBytes(p.totalLogicalBytes))})`,
      ),
      affectedProjectIds: [],
      affectedPaths: [],
      confidence: "medium",
      risk: "requires-manual-review",
      estimatedLogicalOpportunityBytes: "0",
      overlapAdjustedLogicalOpportunityBytes: "0",
      physicalMeasurementAvailable: physicalAvailable,
      prerequisites: [
        "Manual compatibility testing before aligning semver ranges across repositories.",
      ],
      suggestedFutureAction:
        "Standardize shared framework versions gradually with test verification.",
      limitations: [
        "Different major/minor versions cannot safely be collapsed without code and test verification.",
      ],
    });
  }

  // 5. Large framework caches (.next, .turbo, .cache, .parcel-cache, .vite, coverage)
  const cacheProjects = input.projects.filter(
    (p) => BigInt(Math.max(0, p.logicalCacheBytes ?? 0)) >= minThreshold,
  );
  if (cacheProjects.length > 0) {
    const raw = cacheProjects.reduce(
      (sum, p) => sum + BigInt(Math.max(0, p.logicalCacheBytes ?? 0)),
      0n,
    );
    const ids = cacheProjects.map((p) => p.id);
    const adjusted = claimBudget(remainingCacheBudget, ids, raw);
    recommendations.push({
      id: stableRecId(`large-framework-caches:${ids.length}`),
      category: "large-framework-caches",
      title: `Regenerable framework/bundler caches consume ${formatBytes(raw)} across ${cacheProjects.length} project(s)`,
      description: `Directories such as .next, .turbo, .vite, .cache, and coverage can typically be regenerated on next build or test run.`,
      evidence: cacheProjects
        .slice(0, 5)
        .map((p) => `${p.name}: ${formatNullableBytes(p.logicalCacheBytes)}`),
      affectedProjectIds: ids,
      affectedPaths: cacheProjects.flatMap((p) =>
        p.directories.filter((d) => d.category === "cache").map((d) => d.path),
      ),
      confidence: "high",
      risk: "low",
      estimatedLogicalOpportunityBytes: raw.toString(10),
      overlapAdjustedLogicalOpportunityBytes: adjusted.toString(10),
      physicalMeasurementAvailable: physicalAvailable,
      prerequisites: [
        "Ensure active development servers or build pipelines are stopped before future cleanup.",
      ],
      suggestedFutureAction: "Planned Phase 03: orbit clean --caches --dry-run",
      limitations: ["Next rebuild may take longer while caches regenerate."],
    });
  }

  // 6. Large build artifacts (dist, build)
  const buildProjects = input.projects.filter(
    (p) => BigInt(Math.max(0, p.logicalBuildBytes ?? 0)) >= minThreshold,
  );
  if (buildProjects.length > 0) {
    const raw = buildProjects.reduce(
      (sum, p) => sum + BigInt(Math.max(0, p.logicalBuildBytes ?? 0)),
      0n,
    );
    const ids = buildProjects.map((p) => p.id);
    const adjusted = claimBudget(remainingBuildBudget, ids, raw);
    recommendations.push({
      id: stableRecId(`large-build-artifacts:${ids.length}`),
      category: "large-build-artifacts",
      title: `Compiled build outputs (dist/build) total ${formatBytes(raw)}`,
      description: `Generated output directories exist across ${buildProjects.length} project(s). Verify release/publish requirements before removing compiled outputs.`,
      evidence: buildProjects
        .slice(0, 5)
        .map((p) => `${p.name}: ${formatNullableBytes(p.logicalBuildBytes)}`),
      affectedProjectIds: ids,
      affectedPaths: buildProjects.flatMap((p) =>
        p.directories.filter((d) => d.category === "build").map((d) => d.path),
      ),
      confidence: "medium",
      risk: "requires-manual-review",
      estimatedLogicalOpportunityBytes: raw.toString(10),
      overlapAdjustedLogicalOpportunityBytes: adjusted.toString(10),
      physicalMeasurementAvailable: physicalAvailable,
      prerequisites: [
        "Confirm build scripts work locally before deleting compiled dist/build directories.",
      ],
      suggestedFutureAction: "Review manually or verify rebuild commands before cleanup.",
      limitations: [
        "Some packages ship local dist/ directories required by sibling workspace tooling.",
      ],
    });
  }

  // 7. pnpm migration opportunity for npm/yarn isolated projects
  const nonSharedProjects = input.projects.filter(
    (p) =>
      p.hasNodeModules &&
      (p.packageManager === "npm" || p.packageManager === "yarn") &&
      BigInt(Math.max(0, p.logicalDependencyBytes ?? 0)) > 0n,
  );
  if (nonSharedProjects.length >= 2) {
    const raw = nonSharedProjects.reduce(
      (sum, p) => sum + BigInt(Math.max(0, p.logicalDependencyBytes ?? 0)),
      0n,
    );
    const ids = nonSharedProjects.map((p) => p.id);
    const dupEst = parseBigIntBytes(input.duplicates.totalDuplicateLogicalBytes);
    const adjusted = claimBudget(
      remainingDepsBudget,
      ids,
      dupEst > 0n && dupEst < raw ? dupEst : raw / 2n,
    );
    recommendations.push({
      id: stableRecId(`pnpm-migration:${ids.join(",")}`),
      category: "pnpm-migration-opportunity",
      title: `Evaluate pnpm store migration for ${nonSharedProjects.length} npm/Yarn project(s)`,
      description: `Multiple projects use isolated node_modules layouts (${nonSharedProjects.map((p) => p.packageManager).join(", ")}), limiting cross-project file sharing.`,
      evidence: [
        `${nonSharedProjects.length} projects contain separate node_modules totaling ${formatBytes(raw)}`,
      ],
      affectedProjectIds: ids,
      affectedPaths: nonSharedProjects.map((p) => p.path),
      confidence: "medium",
      risk: "moderate",
      estimatedLogicalOpportunityBytes: raw.toString(10),
      overlapAdjustedLogicalOpportunityBytes: adjusted.toString(10),
      physicalMeasurementAvailable: physicalAvailable,
      prerequisites: [
        "Place pnpm global store on the same disk volume as projects.",
        "Test peer dependency strictness and build scripts on a migration git branch.",
      ],
      suggestedFutureAction: "Manual test: git switch -c migrate-to-pnpm && pnpm import",
      limitations: [
        "Phantom dependencies and strict resolution differences can require manifest adjustments.",
      ],
    });
  }

  // 8. Multiple competing lockfiles
  const lockfileConflictProjects = input.projects.filter(
    (p) =>
      p.status === "conflicting-lockfiles" ||
      p.lockfilePaths.length > 1 ||
      p.warnings.some((w) => w.toLowerCase().includes("lockfile")),
  );
  if (lockfileConflictProjects.length > 0) {
    recommendations.push({
      id: stableRecId(`multiple-lockfiles:${lockfileConflictProjects.length}`),
      category: "multiple-lockfiles",
      title: `Resolve competing package manager lockfiles in ${lockfileConflictProjects.length} project(s)`,
      description: `Multiple lockfiles can cause non-deterministic installs and redundant dependency installations.`,
      evidence: lockfileConflictProjects
        .slice(0, 5)
        .map(
          (p) => `${p.name}: ${p.lockfilePaths.map((l) => l.split(/[/\\]/).pop() ?? l).join(", ")}`,
        ),
      affectedProjectIds: lockfileConflictProjects.map((p) => p.id),
      affectedPaths: lockfileConflictProjects.map((p) => p.path),
      confidence: "high",
      risk: "requires-manual-review",
      estimatedLogicalOpportunityBytes: "0",
      overlapAdjustedLogicalOpportunityBytes: "0",
      physicalMeasurementAvailable: physicalAvailable,
      prerequisites: [
        "Decide canonical package manager and verify lockfile integrity before removal.",
      ],
      suggestedFutureAction: "Audit lockfiles and commit a single authoritative lockfile.",
      limitations: ["Metadata hygiene finding; no automatic deletion occurs in Phase 02."],
    });
  }

  // 9. Large global/workspace download caches
  const downloadCaches = input.stores.filter((s) => s.category === "download-cache");
  if (downloadCaches.length > 0) {
    const raw = downloadCaches.reduce((sum, s) => sum + parseBigIntBytes(s.logicalBytes), 0n);
    if (raw >= minThreshold) {
      recommendations.push({
        id: stableRecId(`large-global-caches:${downloadCaches.length}`),
        category: "large-global-caches",
        title: `Observed package manager download caches (${formatBytes(raw)})`,
        description: `Detected ${downloadCaches.length} package manager cache directory/directories (${downloadCaches.map((s) => s.storeType).join(", ")}).`,
        evidence: downloadCaches.map(
          (s) => `${s.storeType}: ${formatBytes(parseBigIntBytes(s.logicalBytes))} (${s.path})`,
        ),
        affectedProjectIds: [],
        affectedPaths: downloadCaches.map((s) => s.path),
        confidence: "medium",
        risk: "low",
        estimatedLogicalOpportunityBytes: raw.toString(10),
        overlapAdjustedLogicalOpportunityBytes: raw.toString(10),
        physicalMeasurementAvailable: physicalAvailable,
        prerequisites: ["Confirm offline installation caches are not needed."],
        suggestedFutureAction: "Inspect with package manager cache tools if disk pressure occurs.",
        limitations: [
          "Tarball/download caches live outside project directories and avoid project overlap.",
        ],
      });
    }
  }

  // 10. Oversized individual dependency directory
  if (input.projects.length > 0) {
    const sortedByDeps = [...input.projects]
      .filter((p) => (p.logicalDependencyBytes ?? 0) >= Number(minThreshold))
      .sort((a, b) => (b.logicalDependencyBytes ?? 0) - (a.logicalDependencyBytes ?? 0));
    const largest = sortedByDeps[0];
    if (largest && largest.logicalDependencyBytes !== null) {
      const largestBytes = BigInt(largest.logicalDependencyBytes);
      const remaining = remainingDepsBudget.get(largest.id) ?? 0n;
      const adjusted = largestBytes <= remaining ? largestBytes : remaining;
      recommendations.push({
        id: stableRecId(`oversized-deps:${largest.id}`),
        category: "oversized-dependency-directory",
        title: `Largest dependency footprint: ${largest.name} (${formatBytes(largestBytes)})`,
        description: `Highest single-project dependency logical size observed in ${largest.name}. Inspect large transitive packages using orbit deps --project ${largest.name}.`,
        evidence: [
          `${largest.name}: ${formatBytes(largestBytes)} across node_modules`,
          `Detected frameworks: ${largest.frameworks.join(", ")}`,
        ],
        affectedProjectIds: [largest.id],
        affectedPaths: [largest.path],
        confidence: "high",
        risk: "informational",
        estimatedLogicalOpportunityBytes: largestBytes.toString(10),
        overlapAdjustedLogicalOpportunityBytes: adjusted.toString(10),
        physicalMeasurementAvailable: physicalAvailable,
        prerequisites: ["Inspect dependency tree before pruning optional or unused dependencies."],
        suggestedFutureAction: `Run: orbit deps --project ${largest.name}`,
        limitations: [
          "Overlap-adjusted against previously claimed inactive/duplicate dependency bytes in the same project.",
        ],
      });
    }
  }

  return recommendations;
}

export function computeOverlapAdjustedOpportunityTotal(
  recommendations: readonly StorageRecommendation[],
): bigint {
  let sum = 0n;
  for (const rec of recommendations) {
    sum += parseBigIntBytes(rec.overlapAdjustedLogicalOpportunityBytes);
  }
  return sum;
}
