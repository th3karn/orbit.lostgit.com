import crypto from "node:crypto";
import path from "node:path";
import {
  buildPackageManagerOperationArgs,
  buildSanitizedSubprocessEnv,
  parsePackageManifestFile,
  resolveProjectBackend,
  resolveTrustedBackendExecutable,
  runTrustedBackendCommand,
  type PackageOperationKind,
} from "@orbit/dependencies";
import type { OrbitIndexStore } from "@orbit/indexer";
import { measureDependencySharing } from "@orbit/shared-store";
import {
  OrbitError,
  type DependencyBackend,
  type InstallationDiagnostic,
  type InstallationPlan,
  type InstallationResult,
  type Project,
} from "@orbit/types";

export interface ExecuteInstallOptions {
  store?: OrbitIndexStore | null | undefined;
  extraEnv?: Record<string, string> | undefined;
  cacheDir?: string | undefined;
  stateDir?: string | undefined;
  timeoutMs?: number | undefined;
  signal?: AbortSignal | undefined;
  preserveRegistryAuth?: boolean | undefined;
}

export async function executeInstallationPlan(
  plan: InstallationPlan,
  options: ExecuteInstallOptions = {},
): Promise<InstallationResult> {
  const operationId = `iop_${crypto.randomBytes(6).toString("hex")}`;
  const diagnostics: InstallationDiagnostic[] = [...plan.diagnostics];
  const commandPreview = plan.executable ? `${plan.executable} ${plan.args.join(" ")}` : "(none)";

  if (plan.dryRun || plan.strategy === "UNSUPPORTED" || !plan.executable) {
    return {
      planId: plan.planId,
      operationId,
      projectId: plan.projectId,
      backend: plan.backend,
      strategy: plan.strategy,
      executed: false,
      success: plan.dryRun && plan.strategy !== "UNSUPPORTED",
      exitCode: null,
      durationMs: 0,
      commandPreview,
      scriptsDisabled: plan.scriptsDisabled,
      hooksDisabled: plan.hooksDisabled,
      offline: plan.offline,
      stdoutRedacted: "",
      stderrRedacted: "",
      diagnostics,
      sharingReport: null,
      completedAt: new Date().toISOString(),
    };
  }

  const resolved = await resolveTrustedBackendExecutable(plan.backend);
  if (!resolved) {
    diagnostics.push({
      severity: "error",
      code: "MISSING_EXECUTABLE",
      message: `Trusted global executable for "${plan.backend}" was not found.`,
    });
    const failed: InstallationResult = {
      planId: plan.planId,
      operationId,
      projectId: plan.projectId,
      backend: plan.backend,
      strategy: plan.strategy,
      executed: false,
      success: false,
      exitCode: 127,
      durationMs: 0,
      commandPreview,
      scriptsDisabled: plan.scriptsDisabled,
      hooksDisabled: plan.hooksDisabled,
      offline: plan.offline,
      stdoutRedacted: "",
      stderrRedacted: "",
      diagnostics,
      sharingReport: null,
      completedAt: new Date().toISOString(),
    };
    if (options.store) {
      options.store.phase4.recordInstallationResult(failed);
      await options.store.flush();
    }
    return failed;
  }

  const storeDirFlagIdx = plan.args.indexOf("--store-dir");
  const explicitStoreDirArg = storeDirFlagIdx >= 0 ? plan.args[storeDirFlagIdx + 1] : undefined;
  const env = buildSanitizedSubprocessEnv({
    backend: plan.backend,
    disableScripts: plan.scriptsDisabled,
    storeDir: explicitStoreDirArg,
    cacheDir: options.cacheDir,
    stateDir: options.stateDir,
    preserveRegistryAuth: options.preserveRegistryAuth,
    extraEnv: options.extraEnv,
  });

  const runRes = await runTrustedBackendCommand({
    resolved,
    args: plan.args,
    cwd: plan.projectPath,
    env,
    timeoutMs: options.timeoutMs ?? 240_000,
    signal: options.signal,
  });

  const success = runRes.exitCode === 0 && !runRes.cancelled && !runRes.timedOut;
  if (runRes.cancelled) {
    diagnostics.push({
      severity: "warning",
      code: "CANCELLED",
      message: "Installation cancelled by caller.",
    });
  } else if (runRes.timedOut) {
    diagnostics.push({
      severity: "error",
      code: "TIMED_OUT",
      message: "Installation timed out before completion.",
    });
  } else if (!success) {
    diagnostics.push({
      severity: "error",
      code: "INSTALL_FAILED",
      message: `${plan.executable} exited with code ${runRes.exitCode}.`,
    });
  }

  const sharingReport = success
    ? await measureDependencySharing({
        projectId: plan.projectId,
        scopePath: plan.projectPath,
        projectDirs: [plan.projectPath],
        backend: plan.backend,
        storePath: plan.storePath,
      })
    : null;

  const result: InstallationResult = {
    planId: plan.planId,
    operationId,
    projectId: plan.projectId,
    backend: plan.backend,
    strategy: plan.strategy,
    executed: true,
    success,
    exitCode: runRes.exitCode,
    durationMs: runRes.durationMs,
    commandPreview,
    scriptsDisabled: plan.scriptsDisabled,
    hooksDisabled: plan.hooksDisabled,
    offline: plan.offline,
    stdoutRedacted: runRes.stdout,
    stderrRedacted: runRes.stderr,
    diagnostics,
    sharingReport,
    completedAt: new Date().toISOString(),
  };

  if (options.store) {
    options.store.phase4.recordInstallationResult(result);
    if (sharingReport) {
      options.store.phase4.saveSharingReport(sharingReport);
    }
    await options.store.flush();
  }

  return result;
}

export async function runProjectPackageOperation(params: {
  project: Project;
  operation: PackageOperationKind;
  packageSpec?: string | undefined;
  dev?: boolean | undefined;
  optional?: boolean | undefined;
  dryRun?: boolean | undefined;
  trustScripts?: boolean | undefined;
  explicitStoreDir?: string | undefined;
  cacheDir?: string | undefined;
  signal?: AbortSignal | undefined;
  extraEnv?: Record<string, string> | undefined;
}): Promise<{
  backend: DependencyBackend;
  supported: boolean;
  executed: boolean;
  commandPreview: string;
  exitCode: number | null;
  stdout: string;
  stderr: string;
  warnings: string[];
}> {
  const manifestRes = await parsePackageManifestFile(
    path.join(params.project.path, "package.json"),
  );
  const backend = await resolveProjectBackend(
    params.project.path,
    manifestRes.manifest,
    params.project.lockfilePaths,
  );

  const cmd = buildPackageManagerOperationArgs({
    backend,
    operation: params.operation,
    packageSpec: params.packageSpec,
    dev: params.dev,
    optional: params.optional,
    disableScripts: !params.trustScripts,
    storeDir: params.explicitStoreDir,
  });

  if (!cmd.supported) {
    throw new OrbitError({
      code: "INVALID_ARGUMENT",
      message: cmd.warnings.join(" ") || `Unsupported operation: ${params.operation}`,
      operation: `pkg-${params.operation}`,
    });
  }

  const exeLabel = backend === "yarn-classic" || backend === "yarn-modern" ? "yarn" : backend;
  const preview = `${exeLabel} ${cmd.args.join(" ")}`;

  if (params.dryRun) {
    return {
      backend,
      supported: true,
      executed: false,
      commandPreview: preview,
      exitCode: null,
      stdout: "",
      stderr: "",
      warnings: cmd.warnings,
    };
  }

  const resolved = await resolveTrustedBackendExecutable(backend);
  if (!resolved) {
    throw new OrbitError({
      code: "PACKAGE_MANAGER_CONFLICT",
      message: `Trusted global executable for "${backend}" is missing.`,
      operation: `pkg-${params.operation}`,
    });
  }

  const env = buildSanitizedSubprocessEnv({
    backend,
    disableScripts: !params.trustScripts,
    storeDir: params.explicitStoreDir,
    cacheDir: params.cacheDir,
    extraEnv: params.extraEnv,
  });

  const runRes = await runTrustedBackendCommand({
    resolved,
    args: cmd.args,
    cwd: params.project.path,
    env,
    signal: params.signal,
  });

  return {
    backend,
    supported: true,
    executed: true,
    commandPreview: preview,
    exitCode: runRes.exitCode,
    stdout: runRes.stdout,
    stderr: runRes.stderr,
    warnings: cmd.warnings,
  };
}
