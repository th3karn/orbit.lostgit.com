import crypto from "node:crypto";
import os from "node:os";
import type { OrbitIndexStore } from "@orbit/indexer";
import { getActiveMaintenancePolicy } from "@orbit/policies";
import {
  createOperationJournal,
  quarantineDirectoryEntry,
  safeRemoveDirectoryTreeNoFollow,
  updateJournalStage,
  type FaultInjector,
} from "@orbit/recovery";
import { probeVolumeFreeSpace } from "@orbit/storage";
import {
  OrbitError,
  type CleanupAuthorization,
  type CleanupPlanV3,
  type Project,
  type QuarantineEntryRecord,
  type StorageRecoveryMeasurement,
} from "@orbit/types";
import { validateStoredPlanIntegrity } from "../authorization/validator.js";
import { validateCandidateContainment } from "../validation/containment.js";

export interface CandidateExecutionOutcome {
  candidateId: string;
  projectId: string;
  relativePath: string;
  status: "SUCCESS" | "SKIPPED" | "BLOCKED" | "FAILED" | "CANCELLED";
  operationId: string | null;
  quarantineEntry: QuarantineEntryRecord | null;
  measurement: StorageRecoveryMeasurement | null;
  reason: string | null;
}

export interface PlanExecutionResult {
  planId: string;
  status: CleanupPlanV3["status"];
  outcomes: CandidateExecutionOutcome[];
  totalLogicalRemovedBytes: string;
  totalQuarantinedBytes: string;
  totalPermanentlyPurgedBytes: string;
}

/**
 * Trusted mutation executor accepting ONLY locally stored, validated, explicitly authorized
 * cleanup plans. Rejects stale plans, acquires deterministic cross-process project locks,
 * revalidates containment before each deletion/quarantine step, and supports cancellation.
 */
export async function executeAuthorizedCleanupPlan(
  store: OrbitIndexStore,
  params: {
    plan: CleanupPlanV3;
    authorization: CleanupAuthorization;
    liveProjects?: readonly Project[] | undefined;
    quarantineBaseOverride?: string | undefined;
    signal?: AbortSignal | undefined;
    faultInjector?: FaultInjector | undefined;
    onProgress?: ((msg: string) => void) | undefined;
  },
): Promise<PlanExecutionResult> {
  const { plan, authorization } = params;
  if (authorization.planId !== plan.planId || authorization.planDigest !== plan.planDigest) {
    throw new OrbitError({
      code: "INVALID_ARGUMENT",
      message: "Authorization does not match exact plan identifier and digest.",
      operation: "cleanup-execute",
    });
  }

  const storedPlan = store.phase3.getCleanupPlan(plan.planId);
  if (!storedPlan || storedPlan.planDigest !== plan.planDigest) {
    throw new OrbitError({
      code: "INVALID_ARGUMENT",
      message: `Plan "${plan.planId}" is not trusted or missing from local Orbit storage.`,
      operation: "cleanup-execute",
    });
  }

  const freshness = await validateStoredPlanIntegrity(store, storedPlan, params.liveProjects);
  if (!freshness.valid) {
    throw new OrbitError({
      code: "STALE_PLAN",
      message: freshness.staleReason ?? "Plan failed pre-execution staleness validation.",
      operation: "cleanup-execute",
    });
  }

  const policy = getActiveMaintenancePolicy(store);
  const lockOpId = `exec_${crypto.randomBytes(6).toString("hex")}`;
  const lockKeys = [
    ...storedPlan.projectIds.map((id) => `project:${id}`),
    ...storedPlan.candidates.map((c) => `path:${c.targetPath}`),
  ];

  const lockResult = store.phase3.tryAcquireLocks({
    lockKeys,
    operationId: lockOpId,
    ownerPid: process.pid,
    hostname: os.hostname(),
    scope: `plan:${storedPlan.planId}`,
  });

  if (!lockResult.acquired) {
    throw new OrbitError({
      code: "OPERATION_CONFLICT",
      message: `Another active Orbit operation holds lock on target project(s): ${lockResult.conflicts.map((c) => `${c.lockKey} (pid ${c.ownerPid})`).join(", ")}`,
      operation: "cleanup-execute",
    });
  }

  const outcomes: CandidateExecutionOutcome[] = [];
  let totalRemoved = 0n;
  let totalQuarantined = 0n;
  let totalPurged = 0n;
  let hadFailure = false;
  let hadCancel = false;

  store.phase3.updatePlanStatus(storedPlan.planId, "EXECUTING");
  await store.flush();

  try {
    for (const candidate of storedPlan.candidates) {
      if (params.signal?.aborted) {
        hadCancel = true;
        outcomes.push({
          candidateId: candidate.candidateId,
          projectId: candidate.projectId,
          relativePath: candidate.relativePath,
          status: "CANCELLED",
          operationId: null,
          quarantineEntry: null,
          measurement: null,
          reason:
            "Cancelled before processing this candidate; prior completed entries remain recorded.",
        });
        continue;
      }

      if (!candidate.eligible || candidate.recoveryStrategy === "blocked-no-op") {
        outcomes.push({
          candidateId: candidate.candidateId,
          projectId: candidate.projectId,
          relativePath: candidate.relativePath,
          status: "BLOCKED",
          operationId: null,
          quarantineEntry: null,
          measurement: null,
          reason: candidate.blockedReason ?? "Candidate marked ineligible",
        });
        continue;
      }

      const precheck = await validateCandidateContainment({
        projectRootPath: candidate.projectRootPath,
        relativePath: candidate.relativePath,
        expectedRootIdentity: candidate.projectRootIdentity,
        expectedCandidateIdentity: candidate.candidateIdentity,
      });

      if (!precheck.valid) {
        hadFailure = true;
        outcomes.push({
          candidateId: candidate.candidateId,
          projectId: candidate.projectId,
          relativePath: candidate.relativePath,
          status: "BLOCKED",
          operationId: null,
          quarantineEntry: null,
          measurement: null,
          reason: precheck.reason,
        });
        continue;
      }

      params.onProgress?.(`Processing ${candidate.projectName}/${candidate.relativePath}`);

      if (candidate.recoveryStrategy === "same-volume-quarantine") {
        try {
          const res = await quarantineDirectoryEntry(store, {
            planId: storedPlan.planId,
            authorizationId: authorization.authorizationId,
            projectId: candidate.projectId,
            projectName: candidate.projectName,
            projectRootPath: candidate.projectRootPath,
            relativePath: candidate.relativePath,
            targetPath: candidate.targetPath,
            expectedIdentity: candidate.candidateIdentity,
            logicalBytes: candidate.logicalBytes,
            allocatedBytes: candidate.allocatedBytes,
            estimatedReclaimableBytes: candidate.estimatedReclaimableBytes,
            retentionDays: policy.quarantineRetentionDays,
            quarantineBaseOverride: params.quarantineBaseOverride,
            faultInjector: params.faultInjector,
          });
          totalRemoved += BigInt(candidate.logicalBytes);
          totalQuarantined += BigInt(candidate.logicalBytes);
          outcomes.push({
            candidateId: candidate.candidateId,
            projectId: candidate.projectId,
            relativePath: candidate.relativePath,
            status: "SUCCESS",
            operationId: res.journalId,
            quarantineEntry: res.quarantineEntry,
            measurement: res.measurement,
            reason: null,
          });
        } catch (error) {
          hadFailure = true;
          outcomes.push({
            candidateId: candidate.candidateId,
            projectId: candidate.projectId,
            relativePath: candidate.relativePath,
            status: "FAILED",
            operationId: null,
            quarantineEntry: null,
            measurement: null,
            reason: error instanceof Error ? error.message : String(error),
          });
        }
      } else {
        // Explicit permanent deletion
        if (!authorization.permanentDeletionAcknowledged) {
          hadFailure = true;
          outcomes.push({
            candidateId: candidate.candidateId,
            projectId: candidate.projectId,
            relativePath: candidate.relativePath,
            status: "BLOCKED",
            operationId: null,
            quarantineEntry: null,
            measurement: null,
            reason: "Permanent deletion acknowledgement required.",
          });
          continue;
        }

        const journal = await createOperationJournal(store, {
          planId: storedPlan.planId,
          authorizationId: authorization.authorizationId,
          projectId: candidate.projectId,
          operationType: "permanent-purge",
          sourcePath: candidate.targetPath,
          sourceIdentity: candidate.candidateIdentity,
          relativePath: candidate.relativePath,
          destinationPath: null,
          recoveryStrategy: "permanent-delete",
          precondition: {
            expectedIdentity: candidate.candidateIdentity,
            permanentDeletionAcknowledged: true,
          },
          faultInjector: params.faultInjector,
        });

        const freeBefore = await probeVolumeFreeSpace(candidate.projectRootPath);
        try {
          await updateJournalStage(store, {
            operationId: journal.operationId,
            status: "PURGING",
            stepName: "permanent-purge-start",
          });
          await safeRemoveDirectoryTreeNoFollow(candidate.targetPath, params.faultInjector);
          const freeAfter = await probeVolumeFreeSpace(candidate.projectRootPath);
          const delta =
            freeBefore !== null && freeAfter !== null
              ? (freeAfter - freeBefore).toString(10)
              : null;

          const meas: StorageRecoveryMeasurement = {
            measurementId: `meas_${crypto.randomBytes(6).toString("hex")}`,
            operationId: journal.operationId,
            projectId: candidate.projectId,
            recordedAt: new Date().toISOString(),
            projectLogicalBytesRemoved: candidate.logicalBytes,
            quarantinedBytes: "0",
            permanentlyPurgedLogicalBytes: candidate.logicalBytes,
            estimatedReclaimableBytes: candidate.estimatedReclaimableBytes,
            observedVolumeFreeSpaceBeforeBytes:
              freeBefore !== null ? freeBefore.toString(10) : null,
            observedVolumeFreeSpaceAfterBytes: freeAfter !== null ? freeAfter.toString(10) : null,
            observedVolumeFreeSpaceDeltaBytes: delta,
            confirmedAttributableRecoveryBytes: null,
            limitations: [
              "Permanent deletion occurred without quarantine; observed free-space delta cannot isolate concurrent OS/application disk writes or external hard links.",
            ],
          };
          store.phase3.saveRecoveryMeasurement(meas);
          await updateJournalStage(store, {
            operationId: journal.operationId,
            status: "PURGED",
            stepName: "permanent-purge-complete",
            recoveryAvailable: false,
            completed: true,
          });
          totalRemoved += BigInt(candidate.logicalBytes);
          totalPurged += BigInt(candidate.logicalBytes);
          outcomes.push({
            candidateId: candidate.candidateId,
            projectId: candidate.projectId,
            relativePath: candidate.relativePath,
            status: "SUCCESS",
            operationId: journal.operationId,
            quarantineEntry: null,
            measurement: meas,
            reason: null,
          });
        } catch (error) {
          hadFailure = true;
          await updateJournalStage(store, {
            operationId: journal.operationId,
            status: "RECOVERY_REQUIRED",
            stepName: "permanent-purge-failed",
            failureMessage: error instanceof Error ? error.message : String(error),
          });
          outcomes.push({
            candidateId: candidate.candidateId,
            projectId: candidate.projectId,
            relativePath: candidate.relativePath,
            status: "FAILED",
            operationId: journal.operationId,
            quarantineEntry: null,
            measurement: null,
            reason: error instanceof Error ? error.message : String(error),
          });
        }
      }
    }

    const finalStatus: CleanupPlanV3["status"] = hadCancel
      ? "PARTIALLY_COMPLETED"
      : hadFailure
        ? outcomes.some((o) => o.status === "SUCCESS")
          ? "PARTIALLY_COMPLETED"
          : "FAILED"
        : "COMPLETED";

    store.phase3.updatePlanStatus(storedPlan.planId, finalStatus);
    await store.flush();

    return {
      planId: storedPlan.planId,
      status: finalStatus,
      outcomes,
      totalLogicalRemovedBytes: totalRemoved.toString(10),
      totalQuarantinedBytes: totalQuarantined.toString(10),
      totalPermanentlyPurgedBytes: totalPurged.toString(10),
    };
  } finally {
    store.phase3.releaseLocksByOperation(lockOpId);
    await store.flush();
  }
}
