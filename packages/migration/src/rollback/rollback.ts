import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import type { OrbitIndexStore } from "@orbit/indexer";
import { quarantineDirectoryEntry, restoreQuarantineEntry } from "@orbit/recovery";
import { readFilesystemIdentity } from "@orbit/storage";
import { OrbitError, type MigrationRollback, type RollbackLevel } from "@orbit/types";
import { sha256File, type MigrationFaultInjector } from "../planning/planner.js";

/**
 * Safely rolls back an Orbit-managed `npm -> pnpm` migration without touching shared store
 * files referenced by other projects and refusing to overwrite conflicting user edits.
 */
export async function rollbackMigration(
  store: OrbitIndexStore,
  params: {
    migrationId: string;
    projectPath: string;
    quarantineBaseOverride?: string | undefined;
    faultInjector?: MigrationFaultInjector | undefined;
  },
): Promise<MigrationRollback> {
  const mig = store.phase4.getMigrationResult(params.migrationId);
  if (!mig) {
    throw new OrbitError({
      code: "PATH_NOT_FOUND",
      message: `Migration "${params.migrationId}" was not found.`,
      operation: "migrate-rollback",
    });
  }

  const backups = store.phase4.listMigrationFileBackups(params.migrationId);
  const conflictingFiles: string[] = [];
  const restoredFiles: string[] = [];
  const warnings: string[] = [];

  if (params.faultInjector) {
    await params.faultInjector("during-rollback", params.migrationId);
  }

  // Detect post-migration user edits BEFORE changing any file
  for (const bak of backups) {
    const dest = path.join(params.projectPath, bak.relativePath);
    const liveHash = await sha256File(dest);
    if (bak.appliedSha256 && liveHash && liveHash !== bak.appliedSha256) {
      conflictingFiles.push(bak.relativePath);
    }
  }

  if (conflictingFiles.length > 0) {
    const blocked: MigrationRollback = {
      rollbackId: `mrb_${crypto.randomBytes(6).toString("hex")}`,
      migrationId: params.migrationId,
      projectId: mig.projectId,
      status: "BLOCKED",
      rollbackLevel: "ROLLBACK_BLOCKED",
      restoredFiles: [],
      conflictingFiles,
      quarantineRestored: false,
      warnings: [
        `Refusing rollback because user modified file(s) after migration: ${conflictingFiles.join(", ")}.`,
      ],
      executedAt: new Date().toISOString(),
    };
    store.phase4.saveMigrationRollback(blocked);
    await store.flush();
    return blocked;
  }

  // Restore original manifest/lockfile/config backups (or remove newly created pnpm-lock.yaml)
  for (const bak of backups) {
    const dest = path.join(params.projectPath, bak.relativePath);
    if (bak.existedBefore && bak.backupPath) {
      try {
        await fs.copyFile(bak.backupPath, dest);
        restoredFiles.push(bak.relativePath);
      } catch (err) {
        warnings.push(`Failed restoring ${bak.relativePath}: ${(err as Error).message}`);
      }
    } else if (!bak.existedBefore) {
      await fs.rm(dest, { force: true }).catch(() => undefined);
      restoredFiles.push(`removed:${bak.relativePath}`);
    }
  }

  // Quarantine new pnpm node_modules safely (never deletes shared store content!)
  const nmPath = path.join(params.projectPath, "node_modules");
  const nmStat = await readFilesystemIdentity(nmPath);
  if (nmStat.exists && nmStat.isDirectory && !nmStat.isSymlink) {
    await quarantineDirectoryEntry(store, {
      planId: mig.migrationPlanId,
      authorizationId: `rb_${params.migrationId}`,
      projectId: mig.projectId,
      projectName: path.basename(params.projectPath),
      projectRootPath: params.projectPath,
      relativePath: "node_modules",
      targetPath: nmPath,
      expectedIdentity: nmStat.identityKey,
      logicalBytes: "0",
      allocatedBytes: null,
      estimatedReclaimableBytes: null,
      retentionDays: 14,
      quarantineBaseOverride: params.quarantineBaseOverride,
    });
  }

  // Restore original npm node_modules from Phase 03 quarantine if available
  let quarantineRestored = false;
  let rollbackLevel: RollbackLevel = "CONFIGURATION_RECOVERY_AVAILABLE";
  if (mig.quarantineId) {
    const qEntry = store.phase3.getQuarantineEntry(mig.quarantineId);
    if (qEntry && qEntry.status === "QUARANTINED") {
      try {
        await restoreQuarantineEntry(store, mig.quarantineId);
        quarantineRestored = true;
        rollbackLevel = "EXACT_DEPENDENCY_RECOVERY_AVAILABLE";
      } catch (err) {
        warnings.push(`Original node_modules quarantine restore failed: ${(err as Error).message}`);
        rollbackLevel = "LOCKED_REINSTALL_REQUIRED";
      }
    } else {
      warnings.push(
        "Original node_modules quarantine entry is no longer active; run `npm ci` to reinstall.",
      );
      rollbackLevel = "LOCKED_REINSTALL_REQUIRED";
    }
  } else {
    rollbackLevel = "LOCKED_REINSTALL_REQUIRED";
  }

  const rollbackRecord: MigrationRollback = {
    rollbackId: `mrb_${crypto.randomBytes(6).toString("hex")}`,
    migrationId: params.migrationId,
    projectId: mig.projectId,
    status: warnings.length === 0 ? "ROLLED_BACK" : "PARTIAL",
    rollbackLevel,
    restoredFiles,
    conflictingFiles: [],
    quarantineRestored,
    warnings,
    executedAt: new Date().toISOString(),
  };

  store.phase4.saveMigrationRollback(rollbackRecord);
  store.phase4.updateMigrationPlanStatus(mig.migrationPlanId, "ROLLED_BACK");
  await store.flush();
  return rollbackRecord;
}
