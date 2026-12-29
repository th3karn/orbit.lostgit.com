import type { OrbitIndexStore } from "@orbit/indexer";
import { readFilesystemIdentity } from "@orbit/storage";
import type { OperationJournalRecord } from "@orbit/types";
import { updateJournalStage } from "../journal/manager.js";

export interface ReconciliationFinding {
  operationId: string;
  previousStatus: OperationJournalRecord["status"];
  reconciledStatus: OperationJournalRecord["status"];
  recoveryAction: string;
}

/**
 * Reconciles incomplete transaction journal entries against actual filesystem evidence after
 * a crash or interrupted run. Idempotent across repeated calls; never deletes unverified paths.
 */
export async function reconcileInterruptedOperations(
  store: OrbitIndexStore,
): Promise<ReconciliationFinding[]> {
  const incomplete = store.phase3.listIncompleteOperationJournals();
  const findings: ReconciliationFinding[] = [];

  for (const op of incomplete) {
    const srcStat = await readFilesystemIdentity(op.sourcePath);
    const destStat = op.destinationPath
      ? await readFilesystemIdentity(op.destinationPath)
      : { exists: false };

    let nextStatus = op.status;
    let action = "Inspection completed; manual review advised.";

    if (op.operationType === "quarantine") {
      if (srcStat.exists && !destStat.exists) {
        nextStatus = "INTERRUPTED";
        action = "Source remains intact and destination absent; safe no-op interruption recorded.";
      } else if (!srcStat.exists && destStat.exists) {
        nextStatus = "RECOVERY_REQUIRED";
        action =
          "Payload was moved to quarantine before DB commit completed; verify or restore quarantine entry.";
      } else if (srcStat.exists && destStat.exists) {
        nextStatus = "RECOVERY_REQUIRED";
        action = "Both source and destination paths exist; manual inspection required.";
      } else {
        nextStatus = "FAILED";
        action = "Neither source nor quarantine destination found; mark failed for audit.";
      }
    } else if (op.operationType === "quarantine-purge" || op.operationType === "permanent-purge") {
      if (!srcStat.exists) {
        nextStatus = "PURGED";
        action = "Interrupted purge destination is absent on disk; marked purged.";
      } else {
        nextStatus = "RECOVERY_REQUIRED";
        action = "Partial purge remains on disk; run explicit purge again if still intended.";
      }
    } else if (op.operationType === "quarantine-restore") {
      if (destStat.exists && !srcStat.exists) {
        nextStatus = "COMMITTED";
        action = "Interrupted quarantine restore succeeded on filesystem; reconciled state.";
      } else {
        nextStatus = "RECOVERY_REQUIRED";
        action = "Interrupted restore requires inspection.";
      }
    } else {
      nextStatus = "INTERRUPTED";
      action = "Interrupted operation marked for re-validation.";
    }

    if (nextStatus !== op.status) {
      await updateJournalStage(store, {
        operationId: op.operationId,
        status: nextStatus,
        stepName: "startup-reconciliation",
        detail: action,
        recoveryAvailable: destStat.exists,
        completed: nextStatus === "PURGED" || nextStatus === "COMMITTED" || nextStatus === "FAILED",
      });
    }

    findings.push({
      operationId: op.operationId,
      previousStatus: op.status,
      reconciledStatus: nextStatus,
      recoveryAction: action,
    });
  }

  return findings;
}
