import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { resolveOrbitQuarantineDir } from "@orbit/config/node";
import type { OrbitIndexStore } from "@orbit/indexer";
import { probeVolumeFreeSpace, readFilesystemIdentity } from "@orbit/storage";
import {
  OrbitError,
  type QuarantineEntryRecord,
  type StorageRecoveryMeasurement,
} from "@orbit/types";
import {
  createOperationJournal,
  triggerFaultIfInjected,
  updateJournalStage,
  type FaultInjector,
} from "../journal/manager.js";

const TRANSIENT_FS_ERRNOS = new Set(["EBUSY", "EACCES", "EPERM"]);

async function renameWithBoundedRetry(fromPath: string, toPath: string): Promise<void> {
  const delaysMs = [0, 80, 180];
  let lastError: unknown = null;

  for (let attempt = 0; attempt < delaysMs.length; attempt += 1) {
    const delay = delaysMs[attempt] ?? 0;
    if (delay > 0) {
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
    try {
      await fs.rename(fromPath, toPath);
      return;
    } catch (error) {
      lastError = error;
      const code = (error as NodeJS.ErrnoException).code ?? "";
      if (!TRANSIENT_FS_ERRNOS.has(code) || attempt === delaysMs.length - 1) {
        throw error;
      }
    }
  }
  throw lastError;
}

async function findNearestExistingDir(targetPath: string): Promise<string | null> {
  let current = path.resolve(targetPath);
  for (let i = 0; i < 64; i += 1) {
    try {
      const st = await fs.lstat(current);
      if (st.isSymbolicLink()) return null;
      if (st.isDirectory()) return current;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        return null;
      }
    }
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return null;
}

export async function resolveSameVolumeQuarantineBase(params: {
  sourcePath: string;
  overrideBaseDir?: string | undefined;
}): Promise<
  { ok: true; quarantineBase: string; volumeId: string | null } | { ok: false; reason: string }
> {
  const sourceParent = path.dirname(path.resolve(params.sourcePath));
  const sourceIdentity = await readFilesystemIdentity(sourceParent);
  if (!sourceIdentity.exists || !sourceIdentity.isDirectory) {
    return { ok: false, reason: `Parent directory does not exist: ${sourceParent}` };
  }

  const preferredBase = params.overrideBaseDir
    ? path.resolve(params.overrideBaseDir)
    : resolveOrbitQuarantineDir();

  const existingAncestor = await findNearestExistingDir(preferredBase);
  if (!existingAncestor) {
    return {
      ok: false,
      reason: `Quarantine location (${preferredBase}) contains an unsafe symlink or missing ancestor.`,
    };
  }

  const qIdentity = await readFilesystemIdentity(existingAncestor);
  if (qIdentity.volumeId === sourceIdentity.volumeId) {
    return {
      ok: true,
      quarantineBase: preferredBase,
      volumeId: sourceIdentity.volumeId,
    };
  }

  // Fallback check: inspect existing pre-created `<driveRoot>.orbit-quarantine` ONLY if it already exists on the source volume
  const driveRoot = path.parse(sourceParent).root;
  const volFallback = path.join(driveRoot, ".orbit-quarantine");
  const fallbackStat = await readFilesystemIdentity(volFallback);
  if (
    fallbackStat.exists &&
    fallbackStat.isDirectory &&
    !fallbackStat.isSymlink &&
    fallbackStat.volumeId === sourceIdentity.volumeId
  ) {
    return {
      ok: true,
      quarantineBase: volFallback,
      volumeId: sourceIdentity.volumeId,
    };
  }

  return {
    ok: false,
    reason: `Same-volume quarantine unavailable: source resides on volume "${sourceIdentity.volumeId ?? "unknown"}" while Orbit quarantine root (${preferredBase}) resides on volume "${qIdentity.volumeId ?? "unknown"}". Orbit refuses silent cross-volume copy+delete or fallback permanent deletion.`,
  };
}

export interface QuarantineDirectoryParams {
  planId: string;
  authorizationId: string;
  projectId: string;
  projectName: string;
  projectRootPath: string;
  relativePath: string;
  targetPath: string;
  expectedIdentity: string | null;
  logicalBytes: string;
  allocatedBytes: string | null;
  estimatedReclaimableBytes: string | null;
  retentionDays: number;
  quarantineBaseOverride?: string | undefined;
  faultInjector?: FaultInjector | undefined;
}

export async function quarantineDirectoryEntry(
  store: OrbitIndexStore,
  params: QuarantineDirectoryParams,
): Promise<{
  journalId: string;
  quarantineEntry: QuarantineEntryRecord;
  measurement: StorageRecoveryMeasurement;
}> {
  const sameVolCheck = await resolveSameVolumeQuarantineBase({
    sourcePath: params.targetPath,
    overrideBaseDir: params.quarantineBaseOverride,
  });

  if (!sameVolCheck.ok) {
    throw new OrbitError({
      code: "UNSUPPORTED_PLATFORM",
      message: sameVolCheck.reason,
      operation: "quarantine",
      safeContext: { targetPath: params.targetPath },
    });
  }

  const journal = await createOperationJournal(store, {
    planId: params.planId,
    authorizationId: params.authorizationId,
    projectId: params.projectId,
    operationType: "quarantine",
    sourcePath: params.targetPath,
    sourceIdentity: params.expectedIdentity,
    relativePath: params.relativePath,
    destinationPath: sameVolCheck.quarantineBase,
    recoveryStrategy: "same-volume-quarantine",
    precondition: {
      expectedIdentity: params.expectedIdentity,
      projectRootPath: params.projectRootPath,
    },
    faultInjector: params.faultInjector,
  });

  const quarantineId = `quar_${crypto.randomBytes(8).toString("hex")}`;
  const quarantineOpDir = path.join(sameVolCheck.quarantineBase, quarantineId);
  const quarantineDest = path.join(quarantineOpDir, path.basename(params.targetPath));

  try {
    await triggerFaultIfInjected(
      params.faultInjector,
      "before-candidate-validation",
      params.targetPath,
    );

    const liveStat = await readFilesystemIdentity(params.targetPath);
    if (!liveStat.exists || liveStat.isSymlink || !liveStat.isDirectory) {
      throw new OrbitError({
        code: "INVALID_ARGUMENT",
        message: `Target cannot be quarantined safely (missing, non-directory, or symbolic link): ${params.targetPath}`,
        operation: "quarantine-validate",
      });
    }
    if (
      params.expectedIdentity &&
      liveStat.identityKey &&
      liveStat.identityKey !== params.expectedIdentity
    ) {
      throw new OrbitError({
        code: "INVALID_ARGUMENT",
        message: `Target filesystem identity changed between planning and execution (${params.expectedIdentity} -> ${liveStat.identityKey}). Aborting mutation.`,
        operation: "quarantine-validate",
      });
    }

    await triggerFaultIfInjected(
      params.faultInjector,
      "after-candidate-validation",
      params.targetPath,
    );

    await updateJournalStage(store, {
      operationId: journal.operationId,
      status: "PREPARED",
      stepName: "candidate-revalidated",
      destinationPath: quarantineDest,
    });

    await fs.mkdir(quarantineOpDir, { recursive: true });
    const qDirIdentity = await readFilesystemIdentity(quarantineOpDir);
    if (qDirIdentity.isSymlink || qDirIdentity.volumeId !== liveStat.volumeId) {
      throw new OrbitError({
        code: "UNSUPPORTED_PLATFORM",
        message: "Quarantine destination volume mismatch or unsafe symlink detected before move.",
        operation: "quarantine-dest",
      });
    }

    const freeBefore = await probeVolumeFreeSpace(params.projectRootPath);

    await updateJournalStage(store, {
      operationId: journal.operationId,
      status: "EXECUTING",
      stepName: "rename-start",
      destinationPath: quarantineDest,
    });

    await triggerFaultIfInjected(params.faultInjector, "before-quarantine-rename", quarantineDest);
    await renameWithBoundedRetry(params.targetPath, quarantineDest);
    await triggerFaultIfInjected(params.faultInjector, "after-quarantine-rename", quarantineDest);

    await updateJournalStage(store, {
      operationId: journal.operationId,
      status: "MOVED",
      stepName: "rename-moved",
      destinationPath: quarantineDest,
    });

    await triggerFaultIfInjected(params.faultInjector, "before-verification", quarantineDest);
    const movedStat = await readFilesystemIdentity(quarantineDest);
    const sourceAfter = await readFilesystemIdentity(params.targetPath);
    if (!movedStat.exists || sourceAfter.exists) {
      throw new OrbitError({
        code: "FILESYSTEM_ERROR",
        message: "Post-move verification failed: destination missing or source still present.",
        operation: "quarantine-verify",
      });
    }
    await triggerFaultIfInjected(params.faultInjector, "after-verification", quarantineDest);

    const freeAfter = await probeVolumeFreeSpace(params.projectRootPath);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + params.retentionDays * 86_400_000).toISOString();

    const qEntry: QuarantineEntryRecord = {
      quarantineId,
      operationId: journal.operationId,
      planId: params.planId,
      projectId: params.projectId,
      projectName: params.projectName,
      originalRootPath: params.projectRootPath,
      originalRelativePath: params.relativePath,
      originalTargetPath: params.targetPath,
      originalIdentity: params.expectedIdentity,
      originalVolumeId: liveStat.volumeId,
      quarantinePath: quarantineDest,
      quarantineIdentity: movedStat.identityKey,
      quarantineVolumeId: movedStat.volumeId,
      logicalBytes: params.logicalBytes,
      allocatedBytes: params.allocatedBytes,
      status: "QUARANTINED",
      createdAt: now.toISOString(),
      retentionDays: params.retentionDays,
      expiresAt,
      verifiedOwnership: true,
      restoredAt: null,
      purgedAt: null,
    };

    const freeDelta =
      freeBefore !== null && freeAfter !== null ? (freeAfter - freeBefore).toString(10) : null;
    const measurement: StorageRecoveryMeasurement = {
      measurementId: `meas_${crypto.randomBytes(6).toString("hex")}`,
      operationId: journal.operationId,
      projectId: params.projectId,
      recordedAt: now.toISOString(),
      projectLogicalBytesRemoved: params.logicalBytes,
      quarantinedBytes: params.logicalBytes,
      permanentlyPurgedLogicalBytes: "0",
      estimatedReclaimableBytes: params.estimatedReclaimableBytes,
      observedVolumeFreeSpaceBeforeBytes: freeBefore !== null ? freeBefore.toString(10) : null,
      observedVolumeFreeSpaceAfterBytes: freeAfter !== null ? freeAfter.toString(10) : null,
      observedVolumeFreeSpaceDeltaBytes: freeDelta,
      confirmedAttributableRecoveryBytes: null,
      limitations: [
        "Same-volume quarantine renames directories without freeing underlying physical blocks until an explicitly authorized permanent purge occurs.",
      ],
    };

    await triggerFaultIfInjected(params.faultInjector, "before-db-commit", quarantineId);

    store.phase3.upsertQuarantineEntry(qEntry);
    store.phase3.saveRecoveryMeasurement(measurement);
    await updateJournalStage(store, {
      operationId: journal.operationId,
      status: "COMMITTED",
      stepName: "quarantine-committed",
      destinationPath: quarantineDest,
      verification: {
        quarantineId,
        quarantineIdentity: movedStat.identityKey,
        sameVolumeVerified: true,
      },
      recoveryAvailable: true,
      completed: true,
    });

    return { journalId: journal.operationId, quarantineEntry: qEntry, measurement };
  } catch (error) {
    const errMsg = error instanceof Error ? error.message : String(error);
    const cur = store.phase3.getOperationJournal(journal.operationId);
    const destExists = await readFilesystemIdentity(quarantineDest)
      .then((s) => s.exists)
      .catch(() => false);
    const srcExists = await readFilesystemIdentity(params.targetPath)
      .then((s) => s.exists)
      .catch(() => true);
    const movedOccurred =
      cur?.status === "MOVED" || cur?.status === "VERIFYING" || destExists || !srcExists;
    await updateJournalStage(store, {
      operationId: journal.operationId,
      status: movedOccurred ? "RECOVERY_REQUIRED" : "FAILED",
      stepName: "quarantine-error",
      destinationPath: movedOccurred ? quarantineDest : null,
      failureMessage: errMsg,
      recoveryAvailable: destExists,
      completed: false,
    }).catch(() => undefined);
    throw error;
  }
}
