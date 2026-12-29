import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { resolveOrbitMigrationBackupsDir } from "@orbit/config/node";
import {
  buildSanitizedSubprocessEnv,
  resolveTrustedBackendExecutable,
  runTrustedBackendCommand,
} from "@orbit/dependencies";
import type { OrbitIndexStore } from "@orbit/indexer";
import { assessProjectPathProtection } from "@orbit/policies";
import {
  createOperationJournal,
  quarantineDirectoryEntry,
  updateJournalStage,
} from "@orbit/recovery";
import { measureDependencySharing } from "@orbit/shared-store";
import { readFilesystemIdentity } from "@orbit/storage";
import { OrbitError, type MigrationPlan, type MigrationResult, type Project } from "@orbit/types";
import {
  sha256File,
  validateMigrationPlanFreshness,
  type MigrationFaultInjector,
} from "../planning/planner.js";

/**
 * Executes an explicitly authorized `npm -> pnpm` migration using Phase 03 locks, journals,
 * exact file backups, same-volume atomic quarantine of original `node_modules`, and a fresh
 * final real-location `pnpm install --frozen-lockfile --ignore-scripts --ignore-pnpmfile`.
 * Never silently deletes `package-lock.json` and never mutates application source code.
 */
export async function executeAuthorizedMigration(
  store: OrbitIndexStore,
  params: {
    plan: MigrationPlan;
    project: Project;
    confirmPlanId: string;
    allowCriticalDiff?: boolean | undefined;
    quarantineBaseOverride?: string | undefined;
    explicitStoreDir?: string | undefined;
    registryUrl?: string | undefined;
    extraEnv?: Record<string, string> | undefined;
    signal?: AbortSignal | undefined;
    faultInjector?: MigrationFaultInjector | undefined;
  },
): Promise<MigrationResult> {
  const { plan, project } = params;
  if (params.confirmPlanId.trim() !== plan.migrationPlanId) {
    throw new OrbitError({
      code: "AUTHORIZATION_REQUIRED",
      message: `Confirmation mismatch: expected exact migration plan ID "${plan.migrationPlanId}".`,
      operation: "migrate-apply",
    });
  }

  const storedPlan = store.phase4.getMigrationPlan(plan.migrationPlanId);
  if (!storedPlan || storedPlan.planDigest !== plan.planDigest) {
    throw new OrbitError({
      code: "STALE_PLAN",
      message: `Migration plan "${plan.migrationPlanId}" is missing or digest mismatched.`,
      operation: "migrate-apply",
    });
  }

  const fresh = await validateMigrationPlanFreshness(store, storedPlan, project);
  if (!fresh.valid) {
    throw new OrbitError({
      code: "STALE_PLAN",
      message: fresh.reason ?? "Migration plan failed staleness check.",
      operation: "migrate-apply",
    });
  }

  const protections = store.phase3.listProtections();
  const protCheck = assessProjectPathProtection({
    projectId: project.id,
    projectRootPath: project.path,
    canonicalProjectRootPath: project.canonicalPath ?? project.path,
    relativePath: "node_modules",
    targetPath: path.join(project.path, "node_modules"),
    protections,
  });
  if (protCheck.protected && protCheck.reason?.includes("explicitly protected")) {
    throw new OrbitError({
      code: "PROTECTED_PROJECT",
      message: protCheck.reason,
      operation: "migrate-apply",
    });
  }

  const criticalDiffs = storedPlan.stagedDifferences.filter((d) => d.severity === "critical");
  if (criticalDiffs.length > 0 && !params.allowCriticalDiff) {
    throw new OrbitError({
      code: "UNSAFE_CANDIDATE",
      message: `Staged migration reported ${criticalDiffs.length} critical dependency difference(s). Review diff and explicitly acknowledge before applying.`,
      operation: "migrate-apply",
    });
  }

  if (!storedPlan.stagingPath) {
    throw new OrbitError({
      code: "INVALID_ARGUMENT",
      message: "Migration plan has not been staged yet. Run `orbit migrate stage <planId>` first.",
      operation: "migrate-apply",
    });
  }
  const stagedLockPath = path.join(storedPlan.stagingPath, "pnpm-lock.yaml");
  try {
    await fs.lstat(stagedLockPath);
  } catch {
    throw new OrbitError({
      code: "STALE_PLAN",
      message: "Staged pnpm-lock.yaml is missing; re-run `orbit migrate stage`.",
      operation: "migrate-apply",
    });
  }

  const resolvedPnpm = await resolveTrustedBackendExecutable("pnpm");
  if (!resolvedPnpm) {
    throw new OrbitError({
      code: "PACKAGE_MANAGER_CONFLICT",
      message: "Trusted global pnpm executable not found.",
      operation: "migrate-apply",
    });
  }

  const startedAt = new Date().toISOString();
  const migrationId = `mig_${crypto.randomBytes(8).toString("hex")}`;
  const effectiveStoreDir = params.explicitStoreDir;
  const warnings: string[] = [];

  const lockResult = store.phase3.tryAcquireLocks({
    lockKeys: [`project:${project.id}`, `path:${project.path}`],
    operationId: migrationId,
    ownerPid: process.pid,
    hostname: os.hostname(),
    scope: `migration:${storedPlan.migrationPlanId}`,
  });
  if (!lockResult.acquired) {
    throw new OrbitError({
      code: "OPERATION_CONFLICT",
      message: `Another Orbit operation holds lock on project "${project.name}".`,
      operation: "migrate-apply",
    });
  }

  const backupBase = resolveOrbitMigrationBackupsDir();
  const backupDir = path.join(backupBase, migrationId);
  let quarantineId: string | null = null;
  let journalId: string | null = null;

  try {
    if (params.faultInjector) {
      await params.faultInjector("before-migration-journal", migrationId);
    }

    const beforeSharing = await measureDependencySharing({
      projectId: project.id,
      scopePath: project.path,
      projectDirs: [project.path],
      backend: storedPlan.sourceBackend,
      storePath: null,
    });

    const journal = await createOperationJournal(store, {
      operationId: migrationId,
      planId: storedPlan.migrationPlanId,
      authorizationId: null,
      projectId: project.id,
      operationType: "hibernate",
      sourcePath: project.path,
      sourceIdentity: storedPlan.projectIdentity,
      relativePath: null,
      destinationPath: backupDir,
      recoveryStrategy: "same-volume-quarantine",
      precondition: {
        migrationPlanId: storedPlan.migrationPlanId,
        sourceBackend: storedPlan.sourceBackend,
        targetBackend: "pnpm",
      },
    });
    journalId = journal.operationId;

    store.phase4.updateMigrationPlanStatus(storedPlan.migrationPlanId, "EXECUTING");
    // Persist initial migration_operations row so migration_file_backups FK holds & crashes leave evidence
    store.phase4.saveMigrationResult({
      migrationId,
      migrationPlanId: storedPlan.migrationPlanId,
      projectId: project.id,
      status: "PARTIAL",
      rollbackLevel: "CONFIGURATION_RECOVERY_AVAILABLE",
      backupDir,
      quarantineId: null,
      differences: storedPlan.stagedDifferences,
      beforeSharing,
      afterSharing: null,
      warnings,
      failureMessage: "Migration in progress.",
      startedAt,
      completedAt: startedAt,
    });
    await store.flush();

    // Backup exact original configuration & lockfiles into Orbit AppData
    if (params.faultInjector) {
      await params.faultInjector("during-config-backup", backupDir);
    }
    await fs.mkdir(backupDir, { recursive: true });
    const filesToBackup = ["package.json", "package-lock.json", "npm-shrinkwrap.json", ".npmrc"];
    for (const rel of filesToBackup) {
      const full = path.join(project.path, rel);
      const origHash = await sha256File(full);
      if (!origHash) continue;
      const dest = path.join(backupDir, rel);
      await fs.copyFile(full, dest);
      store.phase4.saveMigrationFileBackup({
        backupId: `mbak_${crypto.randomBytes(6).toString("hex")}`,
        migrationId,
        relativePath: rel,
        backupPath: dest,
        originalSha256: origHash,
        appliedSha256: origHash,
        existedBefore: true,
        recordedAt: new Date().toISOString(),
      });
    }

    // Track pnpm-lock.yaml prior existence so rollback knows whether to remove it
    const targetLockDest = path.join(project.path, "pnpm-lock.yaml");
    const prePnpmHash = await sha256File(targetLockDest);
    const stagedPnpmHash = await sha256File(stagedLockPath);

    // Quarantine original node_modules atomically on same volume (Phase 03 engine)
    const nmPath = path.join(project.path, "node_modules");
    const nmStat = await readFilesystemIdentity(nmPath);
    if (nmStat.exists && nmStat.isDirectory && !nmStat.isSymlink) {
      const qRes = await quarantineDirectoryEntry(store, {
        planId: storedPlan.migrationPlanId,
        authorizationId: `auth_${migrationId}`,
        projectId: project.id,
        projectName: project.name,
        projectRootPath: project.path,
        relativePath: "node_modules",
        targetPath: nmPath,
        expectedIdentity: nmStat.identityKey,
        logicalBytes: String(Math.max(0, project.logicalDependencyBytes ?? 0)),
        allocatedBytes: null,
        estimatedReclaimableBytes: null,
        retentionDays: 14,
        quarantineBaseOverride: params.quarantineBaseOverride,
      });
      quarantineId = qRes.quarantineEntry.quarantineId;
    }

    if (params.faultInjector) {
      await params.faultInjector("after-quarantine-original", quarantineId ?? "none");
      await params.faultInjector("before-target-lockfile-write", targetLockDest);
    }

    // Record rollback metadata for pnpm-lock.yaml BEFORE writing it
    if (prePnpmHash) {
      await fs.copyFile(targetLockDest, path.join(backupDir, "pnpm-lock.yaml.orig"));
    }
    store.phase4.saveMigrationFileBackup({
      backupId: `mbak_${crypto.randomBytes(6).toString("hex")}`,
      migrationId,
      relativePath: "pnpm-lock.yaml",
      backupPath: prePnpmHash ? path.join(backupDir, "pnpm-lock.yaml.orig") : "",
      originalSha256: prePnpmHash ?? "",
      appliedSha256: stagedPnpmHash,
      existedBefore: Boolean(prePnpmHash),
      recordedAt: new Date().toISOString(),
    });

    await fs.copyFile(stagedLockPath, targetLockDest);

    if (params.faultInjector) {
      await params.faultInjector("after-target-config-change", targetLockDest);
      await params.faultInjector("during-final-install", project.path);
    }

    // Perform fresh final installation at the REAL project location (never moving staged node_modules)
    const env = buildSanitizedSubprocessEnv({
      backend: "pnpm",
      disableScripts: true,
      storeDir: effectiveStoreDir,
      extraEnv: params.extraEnv,
    });
    const installArgs = ["install", "--frozen-lockfile", "--ignore-scripts", "--ignore-pnpmfile"];
    if (effectiveStoreDir) installArgs.push("--store-dir", effectiveStoreDir);
    if (params.registryUrl) installArgs.push("--registry", params.registryUrl);

    const instRes = await runTrustedBackendCommand({
      resolved: resolvedPnpm,
      args: installArgs,
      cwd: project.path,
      env,
      signal: params.signal,
      timeoutMs: 240_000,
    });

    if (instRes.exitCode !== 0) {
      throw new OrbitError({
        code: "FILESYSTEM_ERROR",
        message: `Final pnpm install failed (exit ${instRes.exitCode}): ${(instRes.stderr || instRes.stdout).trim().slice(0, 400)}`,
        operation: "migrate-final-install",
      });
    }

    if (params.faultInjector) {
      await params.faultInjector("before-migration-commit", migrationId);
    }

    const afterSharing = await measureDependencySharing({
      projectId: project.id,
      scopePath: project.path,
      projectDirs: [project.path],
      backend: "pnpm",
      storePath: effectiveStoreDir ?? null,
    });
    store.phase4.saveSharingReport(afterSharing);

    const rollbackLevel = quarantineId
      ? ("EXACT_DEPENDENCY_RECOVERY_AVAILABLE" as const)
      : ("CONFIGURATION_RECOVERY_AVAILABLE" as const);

    const result: MigrationResult = {
      migrationId,
      migrationPlanId: storedPlan.migrationPlanId,
      projectId: project.id,
      status: "COMPLETED",
      rollbackLevel,
      backupDir,
      quarantineId,
      differences: storedPlan.stagedDifferences,
      beforeSharing,
      afterSharing,
      warnings,
      failureMessage: null,
      startedAt,
      completedAt: new Date().toISOString(),
    };

    store.phase4.saveMigrationResult(result);
    store.phase4.updateMigrationPlanStatus(storedPlan.migrationPlanId, "COMPLETED");
    await updateJournalStage(store, {
      operationId: journal.operationId,
      status: "COMMITTED",
      stepName: "migration-committed",
      recoveryAvailable: true,
      completed: true,
    });
    await store.flush();
    return result;
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    const failedResult: MigrationResult = {
      migrationId,
      migrationPlanId: storedPlan.migrationPlanId,
      projectId: project.id,
      status: "FAILED",
      rollbackLevel: quarantineId
        ? "EXACT_DEPENDENCY_RECOVERY_AVAILABLE"
        : "CONFIGURATION_RECOVERY_AVAILABLE",
      backupDir,
      quarantineId,
      differences: storedPlan.stagedDifferences,
      beforeSharing: null,
      afterSharing: null,
      warnings,
      failureMessage: msg,
      startedAt,
      completedAt: new Date().toISOString(),
    };
    store.phase4.saveMigrationResult(failedResult);
    store.phase4.updateMigrationPlanStatus(storedPlan.migrationPlanId, "FAILED");
    if (journalId) {
      await updateJournalStage(store, {
        operationId: journalId,
        status: "RECOVERY_REQUIRED",
        stepName: "migration-failed",
        failureMessage: msg,
        recoveryAvailable: Boolean(quarantineId),
      }).catch(() => undefined);
    }
    await store.flush();
    throw error;
  } finally {
    store.phase3.releaseLocksByOperation(migrationId);
    await store.flush();
  }
}
