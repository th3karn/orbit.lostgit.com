import { assessProjectMigrationCompatibility } from "@orbit/dependencies";
import type { OrbitIndexStore } from "@orbit/indexer";
import type { MigrationCandidate, Project } from "@orbit/types";

export interface BulkMigrationPlanSummary {
  eligible: MigrationCandidate[];
  skipped: Array<{ projectId: string; projectName: string; reason: string }>;
  groupedByVolume: Record<string, string[]>;
  totalEstimatedStagingBytes: string;
}

/**
 * Assesses multiple projects for `npm -> pnpm` migration without modifying any file.
 * Excludes protected projects, nested workspace members, already-pnpm projects, and
 * unsupported managers.
 */
export async function planBulkMigration(
  store: OrbitIndexStore,
  projects: readonly Project[],
): Promise<BulkMigrationPlanSummary> {
  const protections = store.phase3.listProtections();
  const eligible: MigrationCandidate[] = [];
  const skipped: Array<{ projectId: string; projectName: string; reason: string }> = [];
  const groupedByVolume: Record<string, string[]> = {};
  let totalBytes = 0n;

  for (const proj of projects) {
    const isProtected = protections.some(
      (r) =>
        r.scope === "full-project" &&
        (r.projectId === proj.id || r.canonicalPath === (proj.canonicalPath ?? proj.path)),
    );
    if (isProtected) {
      skipped.push({ projectId: proj.id, projectName: proj.name, reason: "Project is protected" });
      continue;
    }
    if (proj.workspaceMembership.isWorkspaceMember && !proj.workspaceMembership.isWorkspaceRoot) {
      skipped.push({
        projectId: proj.id,
        projectName: proj.name,
        reason: "Owned by workspace root; migrate workspace root once instead",
      });
      continue;
    }

    const cand = await assessProjectMigrationCompatibility(proj, projects);
    if (cand.sourceBackend === "pnpm") {
      skipped.push({ projectId: proj.id, projectName: proj.name, reason: "Already uses pnpm" });
      continue;
    }
    if (cand.compatibility === "BLOCKED" || cand.compatibility === "UNSUPPORTED") {
      skipped.push({
        projectId: proj.id,
        projectName: proj.name,
        reason: `${cand.compatibility}: ${cand.risks[0]?.message ?? "not eligible"}`,
      });
      continue;
    }

    eligible.push(cand);
    totalBytes += BigInt(Math.max(0, proj.logicalDependencyBytes ?? 0)) + 1_048_576n;
    const drive = proj.path.slice(0, 2).toUpperCase();
    const list = groupedByVolume[drive];
    if (list) list.push(proj.name);
    else groupedByVolume[drive] = [proj.name];
  }

  return {
    eligible,
    skipped,
    groupedByVolume,
    totalEstimatedStagingBytes: totalBytes.toString(10),
  };
}
