import crypto from "node:crypto";
import path from "node:path";
import {
  getBackendCapabilities,
  parsePackageManifestFile,
  resolveProjectBackend,
} from "@orbit/dependencies";
import { discoverPnpmStore, comparePathVolumes } from "@orbit/shared-store";
import {
  ORBIT_PHASE4_SCHEMA_VERSION,
  type InstallationDiagnostic,
  type InstallationPlan,
  type InstallationStrategy,
  type Project,
} from "@orbit/types";

export interface PlanInstallOptions {
  dryRun?: boolean | undefined;
  offline?: boolean | undefined;
  frozen?: boolean | undefined;
  trustScripts?: boolean | undefined;
  trustHooks?: boolean | undefined;
  explicitStoreDir?: string | undefined;
  readOnlyStore?: boolean | undefined;
}

/**
 * Generates an installation plan that preserves the project's existing package manager.
 * Never silently converts an npm project to pnpm during `orbit install`.
 */
export async function planProjectInstallation(
  project: Project,
  options: PlanInstallOptions = {},
): Promise<InstallationPlan> {
  const diagnostics: InstallationDiagnostic[] = [];
  const manifestRes = await parsePackageManifestFile(path.join(project.path, "package.json"));
  const backend = await resolveProjectBackend(
    project.path,
    manifestRes.manifest,
    project.lockfilePaths,
  );
  const caps = getBackendCapabilities(backend);

  const hasLockfile = project.lockfilePaths.length > 0;
  const frozen = options.frozen ?? hasLockfile;
  const offline = Boolean(options.offline);
  const scriptsDisabled = !options.trustScripts;
  const hooksDisabled = !options.trustHooks;
  const dryRun = options.dryRun !== false;

  if (!manifestRes.exists || !manifestRes.valid) {
    diagnostics.push({
      severity: "error",
      code: "INVALID_MANIFEST",
      message: manifestRes.error ?? "Missing or invalid package.json.",
    });
  }

  let storePath: string | null = options.explicitStoreDir ?? null;
  let sameVolumeStore: boolean | null = null;
  let strategy: InstallationStrategy;
  let executable: string | null = null;
  let args: string[] = [];

  if (backend === "pnpm") {
    executable = "pnpm";
    const discovered = await discoverPnpmStore({
      cwd: project.path,
      explicitStoreDir: options.explicitStoreDir,
      allowMutationProbe: false,
    });
    if (discovered) {
      storePath = discovered.identity.storePath;
      const cmp = await comparePathVolumes(project.path, discovered.identity.storePath);
      sameVolumeStore = cmp.sameVolume;
      if (!cmp.sameVolume) {
        diagnostics.push({
          severity: "warning",
          code: "CROSS_VOLUME_STORE",
          message: `Project and pnpm store (${storePath}) are on different volumes; hard-link sharing unavailable.`,
        });
      }
    }

    if (offline) {
      strategy = "PNPM_OFFLINE";
    } else if (frozen) {
      strategy = "PNPM_FROZEN_INSTALL";
    } else {
      strategy = "PNPM_SHARED_STORE";
    }

    args = ["install"];
    if (frozen && hasLockfile) args.push("--frozen-lockfile");
    if (offline) args.push("--offline");
    if (scriptsDisabled) args.push("--ignore-scripts");
    if (hooksDisabled) args.push("--ignore-pnpmfile");
    if (options.readOnlyStore) args.push("--frozen-store");
    if (options.explicitStoreDir) args.push("--store-dir", options.explicitStoreDir);
    if (!hasLockfile && frozen) {
      diagnostics.push({
        severity: "warning",
        code: "MISSING_LOCKFILE",
        message: "No pnpm-lock.yaml found; frozen install cannot proceed without a lockfile.",
      });
    }
  } else if (backend === "npm") {
    executable = "npm";
    strategy = "PRESERVE_EXISTING_MANAGER";
    if (frozen && hasLockfile) {
      args = ["ci", "--no-audit", "--no-fund"];
    } else {
      args = ["install", "--no-audit", "--no-fund"];
    }
    if (offline) args.push("--offline");
    if (scriptsDisabled) args.push("--ignore-scripts");
    diagnostics.push({
      severity: "info",
      code: "PRESERVED_NPM",
      message:
        "Project uses npm; Orbit preserves npm during `orbit install`. Use `orbit migrate check` to evaluate pnpm sharing.",
    });
  } else if (backend === "yarn-classic" || backend === "yarn-modern") {
    executable = "yarn";
    strategy = "PRESERVE_EXISTING_MANAGER";
    const isModern = backend === "yarn-modern";
    args = ["install"];
    if (frozen && hasLockfile) {
      args.push(isModern ? "--immutable" : "--frozen-lockfile");
    }
    if (offline && !isModern) args.push("--offline");
    if (scriptsDisabled && !isModern) args.push("--ignore-scripts");
    if (isModern && offline) {
      diagnostics.push({
        severity: "warning",
        code: "YARN_MODERN_OFFLINE",
        message: "Yarn Modern offline mode relies on local Yarn cache configuration.",
      });
    }
  } else if (backend === "bun") {
    executable = "bun";
    strategy = "PRESERVE_EXISTING_MANAGER";
    args = ["install"];
    if (frozen && hasLockfile) args.push("--frozen-lockfile");
    if (scriptsDisabled) args.push("--ignore-scripts");
  } else {
    strategy = "UNSUPPORTED";
    diagnostics.push({
      severity: "error",
      code: "UNKNOWN_BACKEND",
      message: "Could not determine package manager for this project.",
    });
  }

  if (scriptsDisabled && caps.supportsScriptDisable) {
    diagnostics.push({
      severity: "info",
      code: "SCRIPTS_DISABLED",
      message:
        "Untrusted lifecycle scripts disabled by default (--ignore-scripts). Pass --trust-scripts to enable.",
    });
  }

  return {
    schemaVersion: ORBIT_PHASE4_SCHEMA_VERSION,
    planId: `inst_${crypto.randomBytes(6).toString("hex")}`,
    projectId: project.id,
    projectName: project.name,
    projectPath: project.path,
    backend,
    strategy,
    executable,
    args,
    storePath,
    sameVolumeStore,
    hasLockfile,
    frozen: frozen && hasLockfile,
    offline,
    scriptsDisabled,
    hooksDisabled,
    requiresNetwork: !offline,
    dryRun,
    diagnostics,
    createdAt: new Date().toISOString(),
  };
}
