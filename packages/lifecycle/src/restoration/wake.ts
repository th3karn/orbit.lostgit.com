import { execFile } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  buildLockedRestoreCommand,
  inspectProjectRestorationPrereqs,
  parsePackageManifestFile,
} from "@orbit/dependencies";
import type { OrbitIndexStore } from "@orbit/indexer";
import {
  createOperationJournal,
  restoreQuarantineEntry,
  triggerFaultIfInjected,
  updateJournalStage,
  type FaultInjector,
} from "@orbit/recovery";
import { readFilesystemIdentity } from "@orbit/storage";
import { OrbitError, type Project, type RestorationVerificationLevel } from "@orbit/types";
import { evaluateRestorationReadiness } from "../readiness/analyzer.js";
import { transitionProjectLifecycle } from "../state/machine.js";

export type PackageManagerRunner = (params: {
  executable: string;
  args: readonly string[];
  cwd: string;
  env?: NodeJS.ProcessEnv | undefined;
  signal?: AbortSignal | undefined;
}) => Promise<{ exitCode: number; stdout: string; stderr: string }>;

export const defaultPackageManagerRunner: PackageManagerRunner = (params) =>
  new Promise((resolve) => {
    const child = execFile(
      params.executable,
      [...params.args],
      {
        cwd: params.cwd,
        env: params.env ?? process.env,
        timeout: 300_000,
        windowsHide: true,
        maxBuffer: 10 * 1024 * 1024,
      },
      (error, stdout, stderr) => {
        const code =
          error && typeof (error as { code?: unknown }).code === "number"
            ? Number((error as { code?: unknown }).code)
            : error
              ? 1
              : 0;
        resolve({ exitCode: code, stdout: stdout ?? "", stderr: stderr ?? "" });
      },
    );

    if (params.signal) {
      const onAbort = () => {
        child.kill("SIGTERM");
      };
      if (params.signal.aborted) {
        onAbort();
      } else {
        params.signal.addEventListener("abort", onAbort, { once: true });
        child.once("exit", () => params.signal?.removeEventListener("abort", onAbort));
      }
    }
  });

export interface WakeProjectOptions {
  strategy?: "auto" | "from-quarantine" | "reinstall" | undefined;
  offline?: boolean | undefined;
  allowLockfileChange?: boolean | undefined;
  trustProjectScripts?: boolean | undefined;
  verifyOnly?: boolean | undefined;
  dryRun?: boolean | undefined;
  pmRunner?: PackageManagerRunner | undefined;
  faultInjector?: FaultInjector | undefined;
  signal?: AbortSignal | undefined;
}

export interface WakeProjectResult {
  projectId: string;
  strategyUsed: "from-quarantine" | "reinstall" | "already-present" | "dry-run";
  verificationLevel: RestorationVerificationLevel;
  executedCommand: string | null;
  scriptsDisabled: boolean;
  warnings: string[];
}

export async function validateRestoredProject(
  project: Project,
  options: { scriptsDisabled: boolean },
): Promise<{ level: RestorationVerificationLevel; warnings: string[] }> {
  const warnings: string[] = [];
  const rootId = await readFilesystemIdentity(project.path);
  if (!rootId.exists || rootId.isSymlink) {
    return {
      level: "RESTORATION_FAILED",
      warnings: ["Project root disappeared or became unsafe."],
    };
  }

  const parsed = await parsePackageManifestFile(path.join(project.path, "package.json"));
  if (!parsed.exists || !parsed.valid || !parsed.manifest) {
    return {
      level: "RESTORATION_FAILED",
      warnings: ["package.json is missing or invalid after restoration."],
    };
  }

  const nmStat = await readFilesystemIdentity(path.join(project.path, "node_modules"));
  if (!nmStat.exists) {
    return {
      level: "RESTORATION_FAILED",
      warnings: ["node_modules directory does not exist after restoration."],
    };
  }

  // Verify declared direct dependencies are resolvable on disk under node_modules
  const missingDirect: string[] = [];
  for (const depName of Object.keys(parsed.manifest.dependencies)) {
    const depPath = path.join(project.path, "node_modules", ...depName.split("/"));
    try {
      await fs.lstat(depPath);
    } catch {
      missingDirect.push(depName);
    }
  }

  if (missingDirect.length > 0) {
    warnings.push(
      `${missingDirect.length} direct dependency folder(s) not directly resolved under node_modules (${missingDirect.slice(0, 5).join(", ")}).`,
    );
    return { level: "RESTORED_WITH_WARNINGS", warnings };
  }

  if (options.scriptsDisabled) {
    const hasScripts = Boolean(
      parsed.manifest.scripts["postinstall"] || parsed.manifest.scripts["install"],
    );
    if (hasScripts) {
      warnings.push(
        "Installed with scripts disabled (--ignore-scripts); lifecycle postinstall scripts have not executed.",
      );
      return { level: "RESTORED_WITH_WARNINGS", warnings };
    }
  }

  return { level: "DEPENDENCY_VALIDATION_PASSED", warnings };
}

export async function wakeProject(
  store: OrbitIndexStore,
  project: Project,
  options: WakeProjectOptions = {},
): Promise<WakeProjectResult> {
  const readiness = await evaluateRestorationReadiness(store, project);
  const prereqs = await inspectProjectRestorationPrereqs(project.path);
  const disableScripts = !options.trustProjectScripts;
  const cmdSpec = buildLockedRestoreCommand(project.packageManager, {
    lockfilePaths: project.lockfilePaths,
    yarnMajorVersion: prereqs.yarnMajorVersion,
    offline: options.offline,
    disableScripts,
  });

  if (options.verifyOnly || options.dryRun) {
    return {
      projectId: project.id,
      strategyUsed: "dry-run",
      verificationLevel: "RUNTIME_VALIDATION_PENDING",
      executedCommand: cmdSpec.supported ? `${cmdSpec.executable} ${cmdSpec.args.join(" ")}` : null,
      scriptsDisabled: disableScripts,
      warnings: [...readiness.reasons, ...cmdSpec.warnings],
    };
  }

  const nmPath = path.join(project.path, "node_modules");
  const nmStat = await readFilesystemIdentity(nmPath);
  const activeQuarantine = store.phase3
    .listQuarantineEntries(project.id)
    .filter((q) => q.status === "QUARANTINED" && q.originalRelativePath === "node_modules")[0];

  const requestedStrategy = options.strategy ?? "auto";
  const shouldUseQuarantine =
    requestedStrategy === "from-quarantine" ||
    (requestedStrategy === "auto" && Boolean(activeQuarantine) && !nmStat.exists);

  const lockOpId = `wake_${crypto.randomBytes(6).toString("hex")}`;
  const lockCheck = store.phase3.tryAcquireLocks({
    lockKeys: [`project:${project.id}`, `path:${project.path}`],
    operationId: lockOpId,
    ownerPid: process.pid,
    hostname: os.hostname(),
    scope: `wake:${project.name}`,
  });
  if (!lockCheck.acquired) {
    throw new OrbitError({
      code: "OPERATION_CONFLICT",
      message: `Operation lock held on "${project.name}": ${lockCheck.conflicts.map((c) => c.lockKey).join(", ")}`,
      operation: "wake",
    });
  }

  const warnings: string[] = [];
  const attemptId = `rest_${crypto.randomBytes(6).toString("hex")}`;
  const startedAt = new Date().toISOString();

  try {
    if (nmStat.exists && requestedStrategy !== "reinstall") {
      const validation = await validateRestoredProject(project, {
        scriptsDisabled: disableScripts,
      });
      return {
        projectId: project.id,
        strategyUsed: "already-present",
        verificationLevel: validation.level,
        executedCommand: null,
        scriptsDisabled: disableScripts,
        warnings: [
          "node_modules already exists on disk; skipped overwriting existing installation.",
          ...validation.warnings,
        ],
      };
    }

    await transitionProjectLifecycle(store, {
      projectId: project.id,
      canonicalPath: project.canonicalPath ?? project.path,
      to: "RESTORING",
      operationId: attemptId,
      reason: shouldUseQuarantine
        ? "Restoring dependencies from Orbit quarantine"
        : `Restoring dependencies via ${cmdSpec.executable}`,
      evidence: readiness.reasons,
    });

    if (shouldUseQuarantine) {
      if (!activeQuarantine) {
        throw new OrbitError({
          code: "PATH_NOT_FOUND",
          message: `No active node_modules quarantine entry exists for project "${project.name}".`,
          operation: "wake-quarantine",
        });
      }
      await restoreQuarantineEntry(store, activeQuarantine.quarantineId, {
        faultInjector: options.faultInjector,
      });

      await transitionProjectLifecycle(store, {
        projectId: project.id,
        canonicalPath: project.canonicalPath ?? project.path,
        to: "VALIDATING",
        operationId: attemptId,
        reason: "Validating quarantined restoration",
        evidence: [activeQuarantine.quarantineId],
      });

      const validation = await validateRestoredProject(project, { scriptsDisabled: false });
      const finalState =
        validation.level === "DEPENDENCY_VALIDATION_PASSED"
          ? "ACTIVE"
          : validation.level === "RESTORED_WITH_WARNINGS"
            ? "ACTIVE_WITH_WARNINGS"
            : "RECOVERY_REQUIRED";

      store.phase3.recordRestorationAttempt({
        attemptId,
        projectId: project.id,
        operationId: activeQuarantine.operationId,
        strategy: "from-quarantine",
        verificationLevel: validation.level,
        executable: null,
        args: [],
        exitCode: 0,
        scriptsDisabled: false,
        startedAt,
        completedAt: new Date().toISOString(),
        diagnostics: validation.warnings.map((w) => ({ severity: "warning", message: w })),
      });

      await transitionProjectLifecycle(store, {
        projectId: project.id,
        canonicalPath: project.canonicalPath ?? project.path,
        to: finalState,
        operationId: attemptId,
        reason: "Quarantine restoration completed",
        evidence: validation.warnings,
        markRestoredAt: finalState === "ACTIVE" || finalState === "ACTIVE_WITH_WARNINGS",
      });

      return {
        projectId: project.id,
        strategyUsed: "from-quarantine",
        verificationLevel: validation.level,
        executedCommand: null,
        scriptsDisabled: false,
        warnings: validation.warnings,
      };
    }

    // Reinstall via package manager adapter
    if (!cmdSpec.supported) {
      await transitionProjectLifecycle(store, {
        projectId: project.id,
        canonicalPath: project.canonicalPath ?? project.path,
        to: "RECOVERY_REQUIRED",
        operationId: attemptId,
        reason: "Reinstallation blocked: missing lockfile or unsupported manager",
        evidence: cmdSpec.warnings,
      });
      throw new OrbitError({
        code: "PACKAGE_MANAGER_CONFLICT",
        message: `Locked reinstallation blocked for "${project.name}": ${cmdSpec.warnings.join(" ")}`,
        operation: "wake-reinstall",
      });
    }

    // Guard against unexpectedly overwriting an existing node_modules (especially with `npm ci`)
    if (nmStat.exists) {
      throw new OrbitError({
        code: "INVALID_ARGUMENT",
        message: `Refusing to run "${cmdSpec.executable} ${cmdSpec.args.join(" ")}" over an existing node_modules directory (${nmPath}).`,
        operation: "wake-reinstall",
      });
    }

    // Verify lockfile didn't drift relative to hibernation manifest
    const latestManifest = store.phase3.getLatestHibernationManifest(project.id);
    if (
      latestManifest?.lockfileFingerprint &&
      readiness.lockfileFingerprint &&
      latestManifest.lockfileFingerprint !== readiness.lockfileFingerprint &&
      !options.allowLockfileChange
    ) {
      throw new OrbitError({
        code: "INVALID_ARGUMENT",
        message:
          "Lockfile content changed since project was hibernated; pass --allow-lockfile-change after reviewing lockfile diff.",
        operation: "wake-reinstall",
      });
    }

    const journal = await createOperationJournal(store, {
      operationId: attemptId,
      planId: null,
      authorizationId: null,
      projectId: project.id,
      operationType: "restore-dependencies",
      sourcePath: project.path,
      sourceIdentity: readiness.manifestFingerprint,
      relativePath: "node_modules",
      destinationPath: nmPath,
      recoveryStrategy: activeQuarantine ? "same-volume-quarantine" : "blocked-no-op",
      precondition: {
        executable: cmdSpec.executable,
        args: cmdSpec.args,
        offline: Boolean(options.offline),
      },
      faultInjector: options.faultInjector,
    });

    await triggerFaultIfInjected(options.faultInjector, "during-restoration", project.name);
    const runner = options.pmRunner ?? defaultPackageManagerRunner;
    const pmEnv = { ...process.env };
    if (disableScripts && project.packageManager === "yarn") {
      pmEnv.YARN_ENABLE_SCRIPTS = "0";
    }

    const runResult = await runner({
      executable: cmdSpec.executable,
      args: cmdSpec.args,
      cwd: project.path,
      env: pmEnv,
      signal: options.signal,
    });

    if (runResult.exitCode !== 0) {
      store.phase3.recordRestorationAttempt({
        attemptId,
        projectId: project.id,
        operationId: journal.operationId,
        strategy: "reinstall",
        verificationLevel: "RESTORATION_FAILED",
        executable: cmdSpec.executable,
        args: cmdSpec.args,
        exitCode: runResult.exitCode,
        scriptsDisabled: disableScripts,
        startedAt,
        completedAt: new Date().toISOString(),
        diagnostics: [
          {
            severity: "error",
            message: `${cmdSpec.executable} exited with code ${runResult.exitCode}`,
          },
        ],
      });
      await updateJournalStage(store, {
        operationId: journal.operationId,
        status: "RECOVERY_REQUIRED",
        stepName: "reinstall-failed",
        failureMessage: `${cmdSpec.executable} failed (exit ${runResult.exitCode})`,
      });
      await transitionProjectLifecycle(store, {
        projectId: project.id,
        canonicalPath: project.canonicalPath ?? project.path,
        to: "RECOVERY_REQUIRED",
        operationId: attemptId,
        reason: `Package manager exited with code ${runResult.exitCode}`,
        evidence: [runResult.stderr.slice(0, 400)],
      });
      throw new OrbitError({
        code: "FILESYSTEM_ERROR",
        message: `Dependency restoration failed (${cmdSpec.executable} exited ${runResult.exitCode}).`,
        operation: "wake-reinstall",
      });
    }

    await transitionProjectLifecycle(store, {
      projectId: project.id,
      canonicalPath: project.canonicalPath ?? project.path,
      to: "VALIDATING",
      operationId: attemptId,
      reason: "Validating installed dependencies",
      evidence: [cmdSpec.executable],
    });

    const validation = await validateRestoredProject(project, { scriptsDisabled: disableScripts });
    warnings.push(...cmdSpec.warnings, ...validation.warnings);

    store.phase3.recordRestorationAttempt({
      attemptId,
      projectId: project.id,
      operationId: journal.operationId,
      strategy: "reinstall",
      verificationLevel: validation.level,
      executable: cmdSpec.executable,
      args: cmdSpec.args,
      exitCode: runResult.exitCode,
      scriptsDisabled: disableScripts,
      startedAt,
      completedAt: new Date().toISOString(),
      diagnostics: warnings.map((w) => ({ severity: "warning", message: w })),
    });

    await updateJournalStage(store, {
      operationId: journal.operationId,
      status: validation.level === "RESTORATION_FAILED" ? "RECOVERY_REQUIRED" : "COMMITTED",
      stepName: "reinstall-verified",
      verification: { level: validation.level },
      completed: true,
    });

    const finalState =
      validation.level === "DEPENDENCY_VALIDATION_PASSED"
        ? "ACTIVE"
        : validation.level === "RESTORED_WITH_WARNINGS"
          ? "ACTIVE_WITH_WARNINGS"
          : "RECOVERY_REQUIRED";

    await transitionProjectLifecycle(store, {
      projectId: project.id,
      canonicalPath: project.canonicalPath ?? project.path,
      to: finalState,
      operationId: attemptId,
      reason: `Validation ended with ${validation.level}`,
      evidence: warnings,
      markRestoredAt: finalState === "ACTIVE" || finalState === "ACTIVE_WITH_WARNINGS",
    });

    return {
      projectId: project.id,
      strategyUsed: "reinstall",
      verificationLevel: validation.level,
      executedCommand: `${cmdSpec.executable} ${cmdSpec.args.join(" ")}`,
      scriptsDisabled: disableScripts,
      warnings,
    };
  } finally {
    store.phase3.releaseLocksByOperation(lockOpId);
    await store.flush();
  }
}
