import crypto from "node:crypto";
import type { OrbitIndexStore } from "@orbit/indexer";
import type {
  OperationJournalRecord,
  OperationJournalStatus,
  RecoveryStrategy,
} from "@orbit/types";

export type FaultInjectionPoint =
  | "before-journal-persist"
  | "after-journal-persist"
  | "before-candidate-validation"
  | "after-candidate-validation"
  | "before-quarantine-rename"
  | "after-quarantine-rename"
  | "before-verification"
  | "after-verification"
  | "before-db-commit"
  | "during-restoration"
  | "during-permanent-purge"
  | "during-cancellation";

/**
 * Internal test-only fault injection hook. Never exposed on CLI flags or HTTP APIs.
 */
export type FaultInjector = (point: FaultInjectionPoint, detail?: string) => Promise<void> | void;

export async function triggerFaultIfInjected(
  injector: FaultInjector | undefined,
  point: FaultInjectionPoint,
  detail?: string,
): Promise<void> {
  if (injector) {
    await injector(point, detail);
  }
}

export function generateOperationId(prefix = "op"): string {
  return `${prefix}_${crypto.randomBytes(8).toString("hex")}`;
}

export async function createOperationJournal(
  store: OrbitIndexStore,
  params: {
    operationId?: string | undefined;
    planId: string | null;
    authorizationId: string | null;
    projectId: string | null;
    operationType: OperationJournalRecord["operationType"];
    sourcePath: string;
    sourceIdentity: string | null;
    relativePath: string | null;
    destinationPath: string | null;
    recoveryStrategy: RecoveryStrategy;
    precondition: Record<string, unknown>;
    faultInjector?: FaultInjector | undefined;
  },
): Promise<OperationJournalRecord> {
  await triggerFaultIfInjected(params.faultInjector, "before-journal-persist", params.sourcePath);

  const record: OperationJournalRecord = {
    operationId: params.operationId ?? generateOperationId("op"),
    planId: params.planId,
    authorizationId: params.authorizationId,
    projectId: params.projectId,
    operationType: params.operationType,
    status: "PREPARING",
    sourcePath: params.sourcePath,
    sourceIdentity: params.sourceIdentity,
    relativePath: params.relativePath,
    destinationPath: params.destinationPath,
    recoveryStrategy: params.recoveryStrategy,
    preconditionJson: JSON.stringify(params.precondition),
    verificationJson: null,
    recoveryAvailable: false,
    failureMessage: null,
    startedAt: new Date().toISOString(),
    completedAt: null,
  };

  store.phase3.insertOperationJournal(record);
  store.phase3.appendOperationStep(
    record.operationId,
    "journal-created",
    "PREPARING",
    params.relativePath ?? undefined,
  );
  await store.flush();

  await triggerFaultIfInjected(params.faultInjector, "after-journal-persist", record.operationId);
  return record;
}

export async function updateJournalStage(
  store: OrbitIndexStore,
  params: {
    operationId: string;
    status: OperationJournalStatus;
    stepName: string;
    detail?: string | undefined;
    destinationPath?: string | null | undefined;
    verification?: Record<string, unknown> | undefined;
    recoveryAvailable?: boolean | undefined;
    failureMessage?: string | null | undefined;
    completed?: boolean | undefined;
  },
): Promise<void> {
  store.phase3.updateOperationJournalStatus({
    operationId: params.operationId,
    status: params.status,
    destinationPath: params.destinationPath,
    verificationJson: params.verification ? JSON.stringify(params.verification) : undefined,
    recoveryAvailable: params.recoveryAvailable,
    failureMessage: params.failureMessage,
    completedAt: params.completed ? new Date().toISOString() : undefined,
  });
  store.phase3.appendOperationStep(
    params.operationId,
    params.stepName,
    params.status,
    params.detail,
  );
  await store.flush();
}
