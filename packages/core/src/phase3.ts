import fs from "node:fs/promises";
import path from "node:path";
import { normalizePathKey } from "@orbit/config";
import { scanProjects } from "@orbit/scanner";
import { OrbitIndexStore } from "@orbit/indexer";
import { assessProjectsInactivity } from "@orbit/insights";
import {
  authorizePlanExecution,
  cancelStoredPlan,
  createCleanupPlan,
  executeAuthorizedCleanupPlan,
  type ClassificationFilterOptions,
  type PlanExecutionResult,
} from "@orbit/cleanup";
import {
  evaluateRestorationReadiness,
  executeBulkOperation,
  executeProjectHibernation,
  planBulkOperation,
  planProjectHibernation,
  reconcileProjectLifecycle,
  runOrbitDevWorkflow,
  wakeProject,
  type BulkExecutionReport,
  type OrbitDevWorkflowOptions,
  type OrbitDevWorkflowResult,
  type WakeProjectOptions,
  type WakeProjectResult,
} from "@orbit/lifecycle";
import {
  disableSchedule,
  getActiveMaintenancePolicy,
  getScheduleStatus,
  listMaintenancePolicies,
  previewScheduledMaintenance,
  protectProjectOrPath,
  saveMaintenancePolicy,
  unprotectProjectOrPath,
} from "@orbit/policies";
import {
  evaluateQuarantineRetentionReminders,
  purgeQuarantineEntry,
  reconcileInterruptedOperations,
  restoreQuarantineEntry,
  summarizeQuarantineTotals,
  type FaultInjector,
} from "@orbit/recovery";
import {
  OrbitError,
  type CleanupPlanV3,
  type HibernationMode,
  type MaintenancePolicyConfig,
  type OperationAuditReport,
  type Project,
  type ProjectLifecycleRecord,
  type ProjectProtectionRecord,
  type QuarantineEntryRecord,
  type RecoveryStrategy,
  type RestorationReadinessReport,
} from "@orbit/types";

export interface ProjectStatusSnapshot {
  project: Project;
  lifecycle: ProjectLifecycleRecord;
  readiness: RestorationReadinessReport;
  protectedRules: ProjectProtectionRecord[];
  activeQuarantine: QuarantineEntryRecord[];
}

export async function withOrbitStore<T>(
  indexPath: string | undefined,
  fn: (store: OrbitIndexStore) => Promise<T>,
): Promise<T> {
  const store = await OrbitIndexStore.open(indexPath);
  try {
    return await fn(store);
  } finally {
    await store.close();
  }
}

export async function resolveProjectsUnderRoot(rootDir: string): Promise<Project[]> {
  const resolved = path.resolve(rootDir);
  const scan = await scanProjects({ root: resolved, measureStorage: true });
  return scan.projects;
}

export async function resolveSingleTargetProject(targetDir: string): Promise<{
  project: Project;
  allProjects: Project[];
}> {
  const resolved = await fs.realpath(path.resolve(targetDir));
  const scan = await scanProjects({ root: resolved, measureStorage: true });
  const resolvedKey = normalizePathKey(resolved);
  const exact = scan.projects.find((p) => normalizePathKey(p.path) === resolvedKey);
  const picked = exact ?? scan.projects[0];
  if (!picked) {
    throw new OrbitError({
      code: "PATH_NOT_FOUND",
      message: `No JavaScript/TypeScript project manifest detected at "${resolved}". Refusing unsafe cleanup outside verified project boundary.`,
      operation: "resolve-project",
    });
  }
  return { project: picked, allProjects: scan.projects };
}

export async function inspectProjectsStatus(params: {
  targetPath: string;
  indexPath?: string | undefined;
}): Promise<ProjectStatusSnapshot[]> {
  const projects = await resolveProjectsUnderRoot(params.targetPath);
  return withOrbitStore(params.indexPath, async (store) => {
    const protections = store.phase3.listProtections();
    const out: ProjectStatusSnapshot[] = [];
    for (const proj of projects) {
      const lifecycle = await reconcileProjectLifecycle(store, proj);
      const readiness = await evaluateRestorationReadiness(store, proj);
      const activeQuarantine = store.phase3
        .listQuarantineEntries(proj.id)
        .filter((q) => q.status === "QUARANTINED");
      const projKey = normalizePathKey(proj.path);
      const sep = projKey.includes("\\") ? "\\" : "/";
      const protectedRules = protections.filter((r) => {
        const ruleKey = normalizePathKey(r.canonicalPath);
        return (
          r.projectId === proj.id || projKey === ruleKey || projKey.startsWith(`${ruleKey}${sep}`)
        );
      });
      out.push({ project: proj, lifecycle, readiness, protectedRules, activeQuarantine });
    }
    return out;
  });
}

export async function planSafeCleanupForPath(params: {
  targetPath: string;
  indexPath?: string | undefined;
  options?: ClassificationFilterOptions | undefined;
  recoveryStrategy?: RecoveryStrategy | undefined;
}): Promise<CleanupPlanV3> {
  const projects = await resolveProjectsUnderRoot(params.targetPath);
  if (projects.length === 0) {
    throw new OrbitError({
      code: "PATH_NOT_FOUND",
      message: `No verified project found at "${params.targetPath}".`,
      operation: "clean-plan",
    });
  }
  return withOrbitStore(params.indexPath, async (store) =>
    createCleanupPlan(store, {
      projects,
      allWorkspaceProjects: projects,
      operationType: projects.length > 1 ? "bulk-cleanup" : "cleanup",
      classificationOptions: params.options,
      recoveryStrategy: params.recoveryStrategy,
    }),
  );
}

export async function applyStoredPlanById(params: {
  planId: string;
  confirmPlanId: string;
  targetRoot?: string | undefined;
  indexPath?: string | undefined;
  permanentDeletionAcknowledged?: boolean | undefined;
  quarantineBaseOverride?: string | undefined;
  signal?: AbortSignal | undefined;
  faultInjector?: FaultInjector | undefined;
}): Promise<PlanExecutionResult> {
  return withOrbitStore(params.indexPath, async (store) => {
    const plan = store.phase3.getCleanupPlan(params.planId);
    if (!plan) {
      throw new OrbitError({
        code: "PATH_NOT_FOUND",
        message: `Plan "${params.planId}" not found.`,
        operation: "plan-apply",
      });
    }
    const scanRoot = params.targetRoot ?? plan.affectedRootPaths[0];
    const liveProjects = scanRoot
      ? await resolveProjectsUnderRoot(scanRoot).catch(() => undefined)
      : undefined;
    const auth = await authorizePlanExecution(store, plan, {
      confirmPlanId: params.confirmPlanId,
      authorizedBy: "explicit-non-interactive",
      permanentDeletionAcknowledged: params.permanentDeletionAcknowledged,
      liveProjects,
    });
    return executeAuthorizedCleanupPlan(store, {
      plan,
      authorization: auth,
      liveProjects,
      quarantineBaseOverride: params.quarantineBaseOverride,
      signal: params.signal,
      faultInjector: params.faultInjector,
    });
  });
}

export async function sleepProjectDryRunOrApply(params: {
  targetPath: string;
  mode?: HibernationMode | undefined;
  recoveryStrategy?: RecoveryStrategy | undefined;
  applyConfirmPlanId?: string | undefined;
  permanentAck?: boolean | undefined;
  workspaceMembersAck?: boolean | undefined;
  indexPath?: string | undefined;
  quarantineBaseOverride?: string | undefined;
  signal?: AbortSignal | undefined;
  faultInjector?: FaultInjector | undefined;
}) {
  const { project, allProjects } = await resolveSingleTargetProject(params.targetPath);
  return withOrbitStore(params.indexPath, async (store) => {
    if (!params.applyConfirmPlanId) {
      const planned = await planProjectHibernation(store, {
        project,
        allWorkspaceProjects: allProjects,
        mode: params.mode,
        recoveryStrategy: params.recoveryStrategy,
      });

      return {
        dryRun: true as const,
        plan: planned.plan,
        affectedWorkspaceMembers: planned.affectedWorkspaceMembers.map((m) => m.name),
      };
    }

    const storedPlan = store.phase3.getCleanupPlan(params.applyConfirmPlanId);
    if (!storedPlan) {
      throw new OrbitError({
        code: "PATH_NOT_FOUND",
        message: `Hibernation plan "${params.applyConfirmPlanId}" not found.`,
        operation: "sleep-apply",
      });
    }

    const res = await executeProjectHibernation(store, {
      project,
      plan: storedPlan,
      confirmPlanId: params.applyConfirmPlanId,
      permanentDeletionAcknowledged: params.permanentAck,
      workspaceMembersAcknowledged: params.workspaceMembersAck,
      allWorkspaceProjects: allProjects,
      quarantineBaseOverride: params.quarantineBaseOverride,
      signal: params.signal,
      faultInjector: params.faultInjector,
    });
    return {
      dryRun: false as const,
      plan: storedPlan,
      result: res,
    };
  });
}

export async function wakeTargetProject(params: {
  targetPath: string;
  indexPath?: string | undefined;
  wakeOptions?: WakeProjectOptions | undefined;
}): Promise<WakeProjectResult> {
  const { project } = await resolveSingleTargetProject(params.targetPath);
  return withOrbitStore(params.indexPath, (store) =>
    wakeProject(store, project, params.wakeOptions),
  );
}

export async function devTargetProject(params: {
  targetPath: string;
  indexPath?: string | undefined;
  devOptions?: OrbitDevWorkflowOptions | undefined;
}): Promise<OrbitDevWorkflowResult> {
  const { project } = await resolveSingleTargetProject(params.targetPath);
  return withOrbitStore(params.indexPath, (store) =>
    runOrbitDevWorkflow(store, project, params.devOptions),
  );
}

export async function buildOperationAuditReport(params: {
  indexPath?: string | undefined;
  redactPaths?: boolean | undefined;
}): Promise<OperationAuditReport> {
  return withOrbitStore(params.indexPath, async (store) => ({
    schemaVersion: "3.0.0",
    generatedAt: new Date().toISOString(),
    redactedPaths: Boolean(params.redactPaths),
    operations: store.phase3.listOperationJournals(100),
    quarantineEntries: store.phase3.listQuarantineEntries(),
    recoveryMeasurements: store.phase3.listRecoveryMeasurements(100),
    protections: store.phase3.listProtections(),
  }));
}

export {
  assessProjectsInactivity,
  cancelStoredPlan,
  disableSchedule,
  evaluateQuarantineRetentionReminders,
  executeBulkOperation,
  getActiveMaintenancePolicy,
  getScheduleStatus,
  listMaintenancePolicies,
  planBulkOperation,
  previewScheduledMaintenance,
  protectProjectOrPath,
  purgeQuarantineEntry,
  reconcileInterruptedOperations,
  restoreQuarantineEntry,
  saveMaintenancePolicy,
  summarizeQuarantineTotals,
  unprotectProjectOrPath,
  type BulkExecutionReport,
  type MaintenancePolicyConfig,
};
