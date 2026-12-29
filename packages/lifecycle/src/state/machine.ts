import type { OrbitIndexStore } from "@orbit/indexer";
import { readFilesystemIdentity } from "@orbit/storage";
import {
  OrbitError,
  type Project,
  type ProjectLifecycleRecord,
  type ProjectLifecycleState,
} from "@orbit/types";

const ALLOWED_TRANSITIONS: Record<ProjectLifecycleState, ReadonlySet<ProjectLifecycleState>> = {
  DISCOVERED: new Set(["ANALYZING", "ACTIVE", "UNMANAGED", "RESTORE_REQUIRED", "UNKNOWN"]),
  UNMANAGED: new Set(["ANALYZING", "ACTIVE", "DISCOVERED"]),
  ACTIVE: new Set([
    "ANALYZING",
    "READY_FOR_HIBERNATION",
    "HIBERNATING",
    "HIBERNATION_PLANNED",
    "ACTIVE_WITH_WARNINGS",
    "RESTORE_REQUIRED",
    "FAILED",
  ]),
  ANALYZING: new Set([
    "ACTIVE",
    "READY_FOR_HIBERNATION",
    "HIBERNATED",
    "PARTIALLY_HIBERNATED",
    "RESTORE_REQUIRED",
    "ACTIVE_WITH_WARNINGS",
    "RECOVERY_REQUIRED",
    "FAILED",
  ]),
  READY_FOR_HIBERNATION: new Set(["HIBERNATION_PLANNED", "HIBERNATING", "ACTIVE", "FAILED"]),
  HIBERNATION_PLANNED: new Set(["HIBERNATING", "READY_FOR_HIBERNATION", "ACTIVE", "FAILED"]),
  HIBERNATING: new Set(["HIBERNATED", "PARTIALLY_HIBERNATED", "RECOVERY_REQUIRED", "FAILED"]),
  HIBERNATED: new Set([
    "RESTORING",
    "RESTORE_REQUIRED",
    "ACTIVE_WITH_WARNINGS",
    "RECOVERY_REQUIRED",
  ]),
  RESTORE_REQUIRED: new Set([
    "RESTORING",
    "ACTIVE_WITH_WARNINGS",
    "HIBERNATED",
    "RECOVERY_REQUIRED",
  ]),
  RESTORING: new Set(["VALIDATING", "PARTIALLY_RESTORED", "RECOVERY_REQUIRED", "FAILED"]),
  VALIDATING: new Set([
    "ACTIVE",
    "ACTIVE_WITH_WARNINGS",
    "PARTIALLY_RESTORED",
    "RECOVERY_REQUIRED",
    "FAILED",
  ]),
  ACTIVE_WITH_WARNINGS: new Set([
    "ANALYZING",
    "ACTIVE",
    "READY_FOR_HIBERNATION",
    "RESTORING",
    "RECOVERY_REQUIRED",
  ]),
  PARTIALLY_HIBERNATED: new Set([
    "HIBERNATING",
    "RESTORING",
    "RECOVERY_REQUIRED",
    "ACTIVE_WITH_WARNINGS",
  ]),
  PARTIALLY_RESTORED: new Set(["RESTORING", "VALIDATING", "RECOVERY_REQUIRED", "FAILED"]),
  RECOVERY_REQUIRED: new Set([
    "RESTORING",
    "VALIDATING",
    "ACTIVE",
    "ACTIVE_WITH_WARNINGS",
    "FAILED",
  ]),
  FAILED: new Set(["ANALYZING", "RECOVERY_REQUIRED", "RESTORING", "ACTIVE", "UNKNOWN"]),
  UNKNOWN: new Set(["DISCOVERED", "ANALYZING", "ACTIVE", "RECOVERY_REQUIRED"]),
};

export function isValidLifecycleTransition(
  from: ProjectLifecycleState,
  to: ProjectLifecycleState,
): boolean {
  if (from === to) return true;
  return ALLOWED_TRANSITIONS[from]?.has(to) ?? false;
}

export async function transitionProjectLifecycle(
  store: OrbitIndexStore,
  params: {
    projectId: string;
    canonicalPath: string;
    to: ProjectLifecycleState;
    operationId?: string | null | undefined;
    reason: string;
    evidence: string[];
    markHibernatedAt?: boolean | undefined;
    markRestoredAt?: boolean | undefined;
  },
): Promise<ProjectLifecycleRecord> {
  const existing = store.phase3.getProjectLifecycle(params.projectId);
  const currentState: ProjectLifecycleState = existing?.state ?? "DISCOVERED";

  if (!isValidLifecycleTransition(currentState, params.to)) {
    throw new OrbitError({
      code: "INVALID_ARGUMENT",
      message: `Invalid project lifecycle state transition: ${currentState} -> ${params.to} (${params.projectId}).`,
      operation: "lifecycle-transition",
      safeContext: { projectId: params.projectId, from: currentState, to: params.to },
    });
  }

  const now = new Date().toISOString();
  const nextRecord: ProjectLifecycleRecord = {
    projectId: params.projectId,
    canonicalPath: params.canonicalPath,
    state: params.to,
    lastOperationId: params.operationId ?? existing?.lastOperationId ?? null,
    lastTransitionReason: params.reason,
    evidenceJson: JSON.stringify(params.evidence),
    updatedAt: now,
    lastRestoredAt: params.markRestoredAt ? now : (existing?.lastRestoredAt ?? null),
    lastHibernatedAt: params.markHibernatedAt ? now : (existing?.lastHibernatedAt ?? null),
  };

  store.phase3.upsertProjectLifecycle(nextRecord);
  store.phase3.appendOperationEvent(
    params.operationId ?? null,
    "lifecycle-transition",
    `${params.projectId}: ${currentState} -> ${params.to} (${params.reason})`,
  );
  await store.flush();
  return nextRecord;
}

/**
 * Reconciles persisted project lifecycle state with actual filesystem evidence without
 * assuming absent node_modules means clean hibernation or present node_modules means verified health.
 */
export async function reconcileProjectLifecycle(
  store: OrbitIndexStore,
  project: Project,
): Promise<ProjectLifecycleRecord> {
  const existing = store.phase3.getProjectLifecycle(project.id);
  const manifest = store.phase3.getLatestHibernationManifest(project.id);
  const nmStat = await readFilesystemIdentity(`${project.path}/node_modules`);
  const quarantineActive = store.phase3
    .listQuarantineEntries(project.id)
    .some((q) => q.status === "QUARANTINED");
  const hasIncompleteOps = store.phase3
    .listIncompleteOperationJournals()
    .some((op) => op.projectId === project.id);

  let derivedState: ProjectLifecycleState;
  const evidence: string[] = [];
  let reason = "Reconciled lifecycle state against filesystem evidence";

  if (hasIncompleteOps) {
    derivedState = "RECOVERY_REQUIRED";
    evidence.push("Incomplete operation journal record detected for project");
  } else if (existing?.state === "HIBERNATED" && nmStat.exists) {
    derivedState = "ACTIVE_WITH_WARNINGS";
    reason =
      "node_modules was restored or installed externally while project was marked HIBERNATED";
    evidence.push("External node_modules directory observed");
  } else if (existing?.state === "HIBERNATED" && !nmStat.exists) {
    derivedState = "HIBERNATED";
    evidence.push("Hibernation manifest recorded and node_modules absent");
  } else if (!nmStat.exists && (project.dependencyCount ?? 0) > 0) {
    if (manifest || quarantineActive) {
      derivedState = "HIBERNATED";
      evidence.push("Hibernation metadata/quarantine exists while node_modules is removed");
    } else {
      derivedState = "RESTORE_REQUIRED";
      reason = "Dependencies absent without Orbit hibernation manifest";
      evidence.push("Declared dependencies missing in node_modules");
    }
  } else if (nmStat.exists) {
    derivedState = project.warnings.length > 0 ? "ACTIVE_WITH_WARNINGS" : "ACTIVE";
    evidence.push("Installed dependency directory present");
  } else {
    derivedState = "DISCOVERED";
    evidence.push("No dependencies declared or installed");
  }

  const now = new Date().toISOString();
  const reconciled: ProjectLifecycleRecord = {
    projectId: project.id,
    canonicalPath: project.canonicalPath ?? project.path,
    state: derivedState,
    lastOperationId: existing?.lastOperationId ?? null,
    lastTransitionReason: reason,
    evidenceJson: JSON.stringify(evidence),
    updatedAt: now,
    lastRestoredAt: existing?.lastRestoredAt ?? null,
    lastHibernatedAt: existing?.lastHibernatedAt ?? null,
  };
  store.phase3.upsertProjectLifecycle(reconciled);
  await store.flush();
  return reconciled;
}
