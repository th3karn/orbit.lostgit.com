import { spawn } from "node:child_process";
import crypto from "node:crypto";
import os from "node:os";
import path from "node:path";
import { parsePackageManifestFile } from "@orbit/dependencies";
import type { OrbitIndexStore } from "@orbit/indexer";
import { OrbitError, type Project } from "@orbit/types";
import {
  wakeProject,
  type WakeProjectOptions,
  type WakeProjectResult,
} from "../restoration/wake.js";
import { reconcileProjectLifecycle } from "../state/machine.js";

export type DevProcessLauncher = (params: {
  executable: string;
  args: readonly string[];
  cwd: string;
  signal?: AbortSignal | undefined;
}) => Promise<{ exitCode: number }>;

export const defaultDevProcessLauncher: DevProcessLauncher = (params) =>
  new Promise((resolve, reject) => {
    const child = spawn(params.executable, [...params.args], {
      cwd: params.cwd,
      stdio: "inherit",
      shell: false,
      windowsHide: false,
    });

    const onAbort = () => {
      child.kill("SIGINT");
    };
    if (params.signal) {
      if (params.signal.aborted) {
        onAbort();
      } else {
        params.signal.addEventListener("abort", onAbort, { once: true });
      }
    }

    child.once("error", (err) => {
      params.signal?.removeEventListener("abort", onAbort);
      reject(err);
    });
    child.once("exit", (code) => {
      params.signal?.removeEventListener("abort", onAbort);
      resolve({ exitCode: code ?? 0 });
    });
  });

export interface OrbitDevWorkflowOptions extends WakeProjectOptions {
  /** Must be explicitly true to launch untrusted repository scripts (`package.json` `scripts.dev`). */
  trustDevScript?: boolean | undefined;
  devLauncher?: DevProcessLauncher | undefined;
}

export interface OrbitDevWorkflowResult {
  projectId: string;
  lifecycleBefore: string;
  wakeResult: WakeProjectResult | null;
  devExecutable: string;
  devArgs: string[];
  launched: boolean;
  exitCode: number | null;
  warnings: string[];
}

export async function runOrbitDevWorkflow(
  store: OrbitIndexStore,
  project: Project,
  options: OrbitDevWorkflowOptions = {},
): Promise<OrbitDevWorkflowResult> {
  const lifecycle = await reconcileProjectLifecycle(store, project);
  const manifestRes = await parsePackageManifestFile(path.join(project.path, "package.json"));
  if (!manifestRes.exists || !manifestRes.valid || !manifestRes.manifest) {
    throw new OrbitError({
      code: "INVALID_MANIFEST",
      message: `Cannot run dev workflow: invalid or missing package.json in ${project.path}.`,
      operation: "orbit-dev",
    });
  }

  const devScript = manifestRes.manifest.scripts["dev"];
  if (!devScript || devScript.trim().length === 0) {
    throw new OrbitError({
      code: "INVALID_ARGUMENT",
      message: `Project "${project.name}" declares no "dev" script inside package.json.`,
      operation: "orbit-dev",
    });
  }

  const pmExec = project.packageManager === "unknown" ? "npm" : project.packageManager;
  const devArgs = pmExec === "npm" ? ["run", "dev"] : ["dev"];
  const warnings: string[] = [];

  if (options.dryRun) {
    const wakePreview =
      lifecycle.state === "HIBERNATED" ||
      lifecycle.state === "RESTORE_REQUIRED" ||
      !project.hasNodeModules
        ? await wakeProject(store, project, { ...options, dryRun: true })
        : null;
    return {
      projectId: project.id,
      lifecycleBefore: lifecycle.state,
      wakeResult: wakePreview,
      devExecutable: pmExec,
      devArgs,
      launched: false,
      exitCode: null,
      warnings: wakePreview?.warnings ?? [],
    };
  }

  let wakeResult: WakeProjectResult | null = null;
  if (
    lifecycle.state === "HIBERNATED" ||
    lifecycle.state === "RESTORE_REQUIRED" ||
    lifecycle.state === "PARTIALLY_HIBERNATED" ||
    !project.hasNodeModules
  ) {
    wakeResult = await wakeProject(store, project, options);
    warnings.push(...wakeResult.warnings);
  }

  if (!options.trustDevScript) {
    throw new OrbitError({
      code: "INVALID_ARGUMENT",
      message: `Launching "${pmExec} ${devArgs.join(" ")}" executes repository code ("${devScript}"). Pass --trust-scripts to confirm execution.`,
      operation: "orbit-dev",
    });
  }

  const lockOpId = `dev_${crypto.randomBytes(6).toString("hex")}`;
  const lockCheck = store.phase3.tryAcquireLocks({
    lockKeys: [`dev:${project.id}`],
    operationId: lockOpId,
    ownerPid: process.pid,
    hostname: os.hostname(),
    scope: `dev:${project.name}`,
  });
  if (!lockCheck.acquired) {
    throw new OrbitError({
      code: "OPERATION_CONFLICT",
      message: `A development server lock is already active for "${project.name}".`,
      operation: "orbit-dev",
    });
  }

  try {
    const launcher = options.devLauncher ?? defaultDevProcessLauncher;
    const launched = await launcher({
      executable: pmExec,
      args: devArgs,
      cwd: project.path,
      signal: options.signal,
    });
    return {
      projectId: project.id,
      lifecycleBefore: lifecycle.state,
      wakeResult,
      devExecutable: pmExec,
      devArgs,
      launched: true,
      exitCode: launched.exitCode,
      warnings,
    };
  } finally {
    store.phase3.releaseLocksByOperation(lockOpId);
    await store.flush();
  }
}
