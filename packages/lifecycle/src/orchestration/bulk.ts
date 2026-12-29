import {
  authorizePlanExecution,
  createCleanupPlan,
  executeAuthorizedCleanupPlan,
} from "@orbit/cleanup";
import { normalizePathKey } from "@orbit/config";
import type { OrbitIndexStore } from "@orbit/indexer";
import type { FaultInjector } from "@orbit/recovery";
import type { CleanupPlanV3, HibernationMode, Project, RecoveryStrategy } from "@orbit/types";
import { createAndPersistHibernationManifest } from "../hibernation/sleep.js";
import { transitionProjectLifecycle } from "../state/machine.js";

export interface BulkSelectionCriteria {
  projects: readonly Project[];
  allWorkspaceProjects?: readonly Project[] | undefined;
  excludeProjectIds?: readonly string[] | undefined;
  minInactivityDays?: number | undefined;
  inactivityDaysByProject?: ReadonlyMap<string, number | null> | undefined;
  minLogicalBytes?: bigint | undefined;
  operationType: "bulk-cleanup" | "bulk-hibernate";
  hibernationMode?: HibernationMode | undefined;
  includeDependencies?: boolean | undefined;
  includeCaches?: boolean | undefined;
  includeBuildOutputs?: boolean | undefined;
  recoveryStrategy?: RecoveryStrategy | undefined;
}

export interface BulkProjectSummary {
  projectId: string;
  projectName: string;
  status:
    "SUCCESS" | "SKIPPED" | "BLOCKED" | "PARTIAL" | "FAILED" | "RECOVERY_REQUIRED" | "CANCELLED";
  logicalRemovedBytes: string;
  reason: string | null;
}

export interface BulkExecutionReport {
  planId: string;
  results: BulkProjectSummary[];
  totalLogicalRemovedBytes: string;
  totalQuarantinedBytes: string;
  totalPermanentlyPurgedBytes: string;
}

export async function planBulkOperation(
  store: OrbitIndexStore,
  criteria: BulkSelectionCriteria,
): Promise<{ plan: CleanupPlanV3; skippedProjects: Array<{ id: string; reason: string }> }> {
  const excludedSet = new Set(criteria.excludeProjectIds ?? []);
  const protections = store.phase3.listProtections();
  const protectedIds = new Set(
    protections
      .filter((r) => r.scope === "full-project")
      .map((r) => r.projectId)
      .filter((id): id is string => id !== null),
  );

  const selectedProjects: Project[] = [];
  const skippedProjects: Array<{ id: string; reason: string }> = [];

  const fullProjectRules = protections.filter((r) => r.scope === "full-project");
  const isFullProjectProtected = (proj: Project): boolean => {
    const projNorm = normalizePathKey(proj.path);
    const canonNorm = normalizePathKey(proj.canonicalPath ?? proj.path);
    const sep = canonNorm.includes("\\") ? "\\" : "/";
    return fullProjectRules.some((r) => {
      if (r.projectId && r.projectId === proj.id) return true;
      const rCanon = normalizePathKey(r.canonicalPath);
      const rTarget = normalizePathKey(r.targetPath);
      return (
        projNorm === rCanon ||
        canonNorm === rCanon ||
        projNorm === rTarget ||
        canonNorm === rTarget ||
        canonNorm.startsWith(`${rCanon}${sep}`) ||
        projNorm.startsWith(`${rTarget}${sep}`)
      );
    });
  };

  for (const proj of criteria.projects) {
    if (excludedSet.has(proj.id)) {
      skippedProjects.push({ id: proj.id, reason: "Explicitly excluded" });
      continue;
    }
    if (protectedIds.has(proj.id) || isFullProjectProtected(proj)) {
      skippedProjects.push({ id: proj.id, reason: "Project is protected" });
      continue;
    }
    if (criteria.minInactivityDays !== undefined) {
      const days = criteria.inactivityDaysByProject?.get(proj.id) ?? null;
      if (days === null || days < criteria.minInactivityDays) {
        skippedProjects.push({
          id: proj.id,
          reason: `Inactivity (${days ?? "unknown"}d) below threshold (${criteria.minInactivityDays}d)`,
        });
        continue;
      }
    }
    if (criteria.minLogicalBytes !== undefined) {
      const projBytes =
        BigInt(Math.max(0, proj.logicalDependencyBytes ?? 0)) +
        BigInt(Math.max(0, proj.logicalCacheBytes ?? 0)) +
        BigInt(Math.max(0, proj.logicalBuildBytes ?? 0));
      if (projBytes < criteria.minLogicalBytes) {
        skippedProjects.push({ id: proj.id, reason: "Project size below minimum threshold" });
        continue;
      }
    }
    selectedProjects.push(proj);
  }

  const plan = await createCleanupPlan(store, {
    projects: selectedProjects,
    allWorkspaceProjects: criteria.allWorkspaceProjects ?? criteria.projects,
    operationType: criteria.operationType,
    hibernationMode:
      criteria.hibernationMode ?? (criteria.operationType === "bulk-hibernate" ? "STANDARD" : null),
    recoveryStrategy: criteria.recoveryStrategy,
    classificationOptions: {
      includeDependencies: criteria.includeDependencies,
      includeCaches: criteria.includeCaches,
      includeBuildOutputs: criteria.includeBuildOutputs,
    },
  });

  return { plan, skippedProjects };
}

export async function executeBulkOperation(
  store: OrbitIndexStore,
  params: {
    plan: CleanupPlanV3;
    confirmPlanId: string;
    projects: readonly Project[];
    permanentDeletionAcknowledged?: boolean | undefined;
    quarantineBaseOverride?: string | undefined;
    signal?: AbortSignal | undefined;
    faultInjector?: FaultInjector | undefined;
  },
): Promise<BulkExecutionReport> {
  const auth = await authorizePlanExecution(store, params.plan, {
    confirmPlanId: params.confirmPlanId,
    authorizedBy: "explicit-non-interactive",
    permanentDeletionAcknowledged: params.permanentDeletionAcknowledged,
    liveProjects: params.projects,
  });

  const exec = await executeAuthorizedCleanupPlan(store, {
    plan: params.plan,
    authorization: auth,
    liveProjects: params.projects,
    quarantineBaseOverride: params.quarantineBaseOverride,
    signal: params.signal,
    faultInjector: params.faultInjector,
  });

  const results: BulkProjectSummary[] = [];
  for (const projectId of params.plan.projectIds) {
    const project = params.projects.find((p) => p.id === projectId);
    const projOutcomes = exec.outcomes.filter((o) => o.projectId === projectId);
    const okCount = projOutcomes.filter((o) => o.status === "SUCCESS").length;
    const failCount = projOutcomes.filter((o) => o.status === "FAILED").length;
    const cancelCount = projOutcomes.filter((o) => o.status === "CANCELLED").length;
    const blockCount = projOutcomes.filter((o) => o.status === "BLOCKED").length;

    let removed = 0n;
    const quarantineIds: string[] = [];
    const relPaths: string[] = [];
    for (const o of projOutcomes) {
      if (o.status === "SUCCESS") {
        relPaths.push(o.relativePath);
        if (o.quarantineEntry) quarantineIds.push(o.quarantineEntry.quarantineId);
        if (o.measurement) removed += BigInt(o.measurement.projectLogicalBytesRemoved);
      }
    }

    let status: BulkProjectSummary["status"];
    if (cancelCount > 0 && okCount === 0) status = "CANCELLED";
    else if (failCount > 0 && okCount === 0) status = "FAILED";
    else if (okCount > 0 && (failCount > 0 || cancelCount > 0)) status = "PARTIAL";
    else if (blockCount > 0 && okCount === 0) status = "BLOCKED";
    else if (okCount === 0) status = "SKIPPED";
    else status = "SUCCESS";

    if (project && params.plan.operationType === "bulk-hibernate" && okCount > 0) {
      await createAndPersistHibernationManifest(store, {
        operationId: `bulk_${params.plan.planId}_${project.id}`,
        project,
        allWorkspaceProjects: params.projects,
        mode: params.plan.hibernationMode ?? "STANDARD",
        removedRelativePaths: relPaths,
        quarantineIds,
      });
      await transitionProjectLifecycle(store, {
        projectId: project.id,
        canonicalPath: project.canonicalPath ?? project.path,
        to: status === "PARTIAL" ? "PARTIALLY_HIBERNATED" : "HIBERNATED",
        operationId: params.plan.planId,
        reason: `Bulk hibernation outcome: ${status}`,
        evidence: relPaths,
        markHibernatedAt: status === "SUCCESS",
      });
    }

    results.push({
      projectId,
      projectName: project?.name ?? projectId,
      status,
      logicalRemovedBytes: removed.toString(10),
      reason: projOutcomes.find((o) => o.reason)?.reason ?? null,
    });
  }

  return {
    planId: params.plan.planId,
    results,
    totalLogicalRemovedBytes: exec.totalLogicalRemovedBytes,
    totalQuarantinedBytes: exec.totalQuarantinedBytes,
    totalPermanentlyPurgedBytes: exec.totalPermanentlyPurgedBytes,
  };
}
