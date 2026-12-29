import crypto from "node:crypto";
import type { Dirent } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { normalizePathKey } from "@orbit/config";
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

/**
 * Safely deletes a directory tree without following symbolic links or Windows junctions.
 * Symlinks/junctions are unlinked cleanly without entering their target directories.
 */
export async function safeRemoveDirectoryTreeNoFollow(
  targetPath: string,
  faultInjector?: FaultInjector,
): Promise<{ removedFiles: number; removedDirs: number; unlinkedSymlinks: number }> {
  const rootIdentity = await readFilesystemIdentity(targetPath);
  if (!rootIdentity.exists) {
    return { removedFiles: 0, removedDirs: 0, unlinkedSymlinks: 0 };
  }
  if (rootIdentity.isSymlink) {
    await fs.unlink(targetPath);
    return { removedFiles: 0, removedDirs: 0, unlinkedSymlinks: 1 };
  }
  if (!rootIdentity.isDirectory) {
    await fs.unlink(targetPath);
    return { removedFiles: 1, removedDirs: 0, unlinkedSymlinks: 0 };
  }

  let removedFiles = 0;
  let removedDirs = 0;
  let unlinkedSymlinks = 0;

  // Iterative post-order directory removal so symlinks/junctions are never recursed into
  const stack: Array<{ dir: string; expanded: boolean }> = [{ dir: targetPath, expanded: false }];

  while (stack.length > 0) {
    const current = stack.pop();
    if (!current) continue;

    if (current.expanded) {
      await triggerFaultIfInjected(faultInjector, "during-permanent-purge", current.dir);
      await fs.rmdir(current.dir);
      removedDirs += 1;
      continue;
    }

    let entries: Dirent[];
    try {
      entries = await fs.readdir(current.dir, { withFileTypes: true });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        continue;
      }
      throw error;
    }

    stack.push({ dir: current.dir, expanded: true });

    for (const entry of entries) {
      const fullPath = path.join(current.dir, entry.name);
      const st = await fs.lstat(fullPath);
      if (st.isSymbolicLink()) {
        await fs.unlink(fullPath);
        unlinkedSymlinks += 1;
        continue;
      }
      if (st.isDirectory()) {
        stack.push({ dir: fullPath, expanded: false });
      } else {
        await triggerFaultIfInjected(faultInjector, "during-permanent-purge", fullPath);
        await fs.unlink(fullPath);
        removedFiles += 1;
      }
    }
  }

  return { removedFiles, removedDirs, unlinkedSymlinks };
}

export async function restoreQuarantineEntry(
  store: OrbitIndexStore,
  idOrOperationId: string,
  options: { faultInjector?: FaultInjector | undefined } = {},
): Promise<QuarantineEntryRecord> {
  const entry = store.phase3.getQuarantineEntry(idOrOperationId);
  if (!entry) {
    throw new OrbitError({
      code: "PATH_NOT_FOUND",
      message: `Quarantine entry "${idOrOperationId}" was not found.`,
      operation: "quarantine-restore",
    });
  }
  if (!entry.verifiedOwnership) {
    throw new OrbitError({
      code: "INVALID_ARGUMENT",
      message: `Quarantine entry "${entry.quarantineId}" lacks verified Orbit ownership.`,
      operation: "quarantine-restore",
    });
  }
  if (entry.status === "PURGED") {
    throw new OrbitError({
      code: "INVALID_ARGUMENT",
      message: `Quarantine entry "${entry.quarantineId}" was permanently purged and cannot be restored from quarantine.`,
      operation: "quarantine-restore",
    });
  }
  if (entry.status === "RESTORED") {
    return entry;
  }

  const rootStat = await readFilesystemIdentity(entry.originalRootPath);
  if (!rootStat.exists || rootStat.isSymlink || !rootStat.isDirectory) {
    throw new OrbitError({
      code: "PATH_NOT_FOUND",
      message: `Original project root "${entry.originalRootPath}" is missing or unsafe.`,
      operation: "quarantine-restore",
    });
  }

  // Strictly contain restoration destination within originalRootPath
  const expectedDest = path.resolve(entry.originalRootPath, entry.originalRelativePath);
  const rootNorm = normalizePathKey(entry.originalRootPath);
  const destNorm = normalizePathKey(expectedDest);
  const sep = rootNorm.includes("\\") ? "\\" : "/";
  if (!destNorm.startsWith(`${rootNorm}${sep}`)) {
    throw new OrbitError({
      code: "INVALID_ARGUMENT",
      message: `Destination escapes original project root boundary: ${expectedDest}`,
      operation: "quarantine-restore",
    });
  }

  const destParent = path.dirname(expectedDest);
  const parentStat = await readFilesystemIdentity(destParent);
  if (parentStat.isSymlink) {
    throw new OrbitError({
      code: "INVALID_ARGUMENT",
      message: `Refusing to restore through symbolic link parent directory: ${destParent}`,
      operation: "quarantine-restore",
    });
  }

  const existingDest = await readFilesystemIdentity(expectedDest);
  if (existingDest.exists) {
    throw new OrbitError({
      code: "INVALID_ARGUMENT",
      message: `Destination already exists (${expectedDest}). Orbit refuses to overwrite newly installed or user-modified content during quarantine restore.`,
      operation: "quarantine-restore",
      safeContext: { destinationPath: expectedDest },
    });
  }

  const qStat = await readFilesystemIdentity(entry.quarantinePath);
  if (!qStat.exists || qStat.isSymlink) {
    store.phase3.upsertQuarantineEntry({ ...entry, status: "MISSING" });
    await store.flush();
    throw new OrbitError({
      code: "PATH_NOT_FOUND",
      message: `Quarantined payload is missing on disk at ${entry.quarantinePath}.`,
      operation: "quarantine-restore",
    });
  }
  if (
    entry.quarantineIdentity &&
    qStat.identityKey &&
    qStat.identityKey !== entry.quarantineIdentity
  ) {
    throw new OrbitError({
      code: "INVALID_ARGUMENT",
      message: "Quarantined payload filesystem identity changed unexpectedly; aborting restore.",
      operation: "quarantine-restore",
    });
  }

  const journal = await createOperationJournal(store, {
    planId: entry.planId,
    authorizationId: null,
    projectId: entry.projectId,
    operationType: "quarantine-restore",
    sourcePath: entry.quarantinePath,
    sourceIdentity: qStat.identityKey,
    relativePath: entry.originalRelativePath,
    destinationPath: expectedDest,
    recoveryStrategy: "same-volume-quarantine",
    precondition: { quarantineId: entry.quarantineId },
    faultInjector: options.faultInjector,
  });

  try {
    await triggerFaultIfInjected(options.faultInjector, "during-restoration", entry.quarantineId);
    store.phase3.upsertQuarantineEntry({ ...entry, status: "RESTORING" });
    await fs.rename(entry.quarantinePath, expectedDest);

    // Best-effort cleanup of now-empty operation container folder in Orbit quarantine
    const parentOpDir = path.dirname(entry.quarantinePath);
    await fs.rmdir(parentOpDir).catch(() => undefined);

    const restoredEntry: QuarantineEntryRecord = {
      ...entry,
      status: "RESTORED",
      restoredAt: new Date().toISOString(),
    };
    store.phase3.upsertQuarantineEntry(restoredEntry);
    await updateJournalStage(store, {
      operationId: journal.operationId,
      status: "COMMITTED",
      stepName: "quarantine-restored",
      destinationPath: expectedDest,
      recoveryAvailable: false,
      completed: true,
    });
    return restoredEntry;
  } catch (error) {
    store.phase3.upsertQuarantineEntry({ ...entry, status: "FAILED" });
    await updateJournalStage(store, {
      operationId: journal.operationId,
      status: "RECOVERY_REQUIRED",
      stepName: "quarantine-restore-failed",
      failureMessage: error instanceof Error ? error.message : String(error),
    });
    throw error;
  }
}

export async function purgeQuarantineEntry(
  store: OrbitIndexStore,
  idOrOperationId: string,
  options: {
    confirmPermanentPurge: boolean;
    quarantineBaseOverride?: string | undefined;
    faultInjector?: FaultInjector | undefined;
  },
): Promise<{ entry: QuarantineEntryRecord; measurement: StorageRecoveryMeasurement }> {
  if (!options.confirmPermanentPurge) {
    throw new OrbitError({
      code: "INVALID_ARGUMENT",
      message: "Permanent purge requires explicit permanent deletion confirmation.",
      operation: "quarantine-purge",
    });
  }

  const entry = store.phase3.getQuarantineEntry(idOrOperationId);
  if (!entry) {
    throw new OrbitError({
      code: "PATH_NOT_FOUND",
      message: `Quarantine entry "${idOrOperationId}" was not found.`,
      operation: "quarantine-purge",
    });
  }
  if (entry.status === "PURGED") {
    throw new OrbitError({
      code: "INVALID_ARGUMENT",
      message: `Quarantine entry "${entry.quarantineId}" is already purged.`,
      operation: "quarantine-purge",
    });
  }

  // Verify entry belongs strictly inside an Orbit-owned quarantine directory (AppData, override, or .orbit-quarantine)
  const defaultQNorm = normalizePathKey(
    path.resolve(options.quarantineBaseOverride ?? resolveOrbitQuarantineDir()),
  );
  const entryQNorm = normalizePathKey(path.resolve(entry.quarantinePath));
  const sep = entryQNorm.includes("\\") ? "\\" : "/";
  const isOrbitOwnedPath =
    entryQNorm.startsWith(`${defaultQNorm}${sep}`) ||
    entryQNorm.includes(`${sep}.orbit-quarantine${sep}`) ||
    entryQNorm.includes(`${sep}quarantine${sep}`);

  if (!entry.verifiedOwnership || !isOrbitOwnedPath) {
    throw new OrbitError({
      code: "INVALID_ARGUMENT",
      message: `Refusing to purge path outside Orbit quarantine ownership boundary: ${entry.quarantinePath}`,
      operation: "quarantine-purge",
    });
  }

  const journal = await createOperationJournal(store, {
    planId: entry.planId,
    authorizationId: null,
    projectId: entry.projectId,
    operationType: "quarantine-purge",
    sourcePath: entry.quarantinePath,
    sourceIdentity: entry.quarantineIdentity,
    relativePath: entry.originalRelativePath,
    destinationPath: null,
    recoveryStrategy: "permanent-delete",
    precondition: { quarantineId: entry.quarantineId, confirmPermanentPurge: true },
    faultInjector: options.faultInjector,
  });

  const freeBefore = await probeVolumeFreeSpace(path.dirname(entry.quarantinePath));

  try {
    await updateJournalStage(store, {
      operationId: journal.operationId,
      status: "PURGING",
      stepName: "purge-start",
    });
    store.phase3.upsertQuarantineEntry({ ...entry, status: "PURGING" });
    await store.flush();

    const opContainer = path.dirname(entry.quarantinePath);
    await safeRemoveDirectoryTreeNoFollow(entry.quarantinePath, options.faultInjector);
    await fs.rmdir(opContainer).catch(() => undefined);

    const freeAfter = await probeVolumeFreeSpace(path.dirname(opContainer));
    const purgedAt = new Date().toISOString();
    const updatedEntry: QuarantineEntryRecord = {
      ...entry,
      status: "PURGED",
      purgedAt,
    };
    store.phase3.upsertQuarantineEntry(updatedEntry);

    const delta =
      freeBefore !== null && freeAfter !== null ? (freeAfter - freeBefore).toString(10) : null;
    const measurement: StorageRecoveryMeasurement = {
      measurementId: `meas_${crypto.randomBytes(6).toString("hex")}`,
      operationId: journal.operationId,
      projectId: entry.projectId,
      recordedAt: purgedAt,
      projectLogicalBytesRemoved: "0",
      quarantinedBytes: "0",
      permanentlyPurgedLogicalBytes: entry.logicalBytes,
      estimatedReclaimableBytes: entry.logicalBytes,
      observedVolumeFreeSpaceBeforeBytes: freeBefore !== null ? freeBefore.toString(10) : null,
      observedVolumeFreeSpaceAfterBytes: freeAfter !== null ? freeAfter.toString(10) : null,
      observedVolumeFreeSpaceDeltaBytes: delta,
      confirmedAttributableRecoveryBytes: null,
      limitations: [
        "Observed volume free-space delta can include unrelated OS or concurrent application writes; physical recovery is also affected by external hard links, snapshots, and CoW clones.",
      ],
    };

    store.phase3.saveRecoveryMeasurement(measurement);
    await updateJournalStage(store, {
      operationId: journal.operationId,
      status: "PURGED",
      stepName: "purge-complete",
      recoveryAvailable: false,
      completed: true,
    });

    return { entry: updatedEntry, measurement };
  } catch (error) {
    store.phase3.upsertQuarantineEntry({ ...entry, status: "FAILED" });
    await updateJournalStage(store, {
      operationId: journal.operationId,
      status: "RECOVERY_REQUIRED",
      stepName: "purge-failed",
      failureMessage: error instanceof Error ? error.message : String(error),
    });
    throw error;
  }
}
