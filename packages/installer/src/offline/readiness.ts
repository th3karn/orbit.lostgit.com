import fs from "node:fs/promises";
import path from "node:path";
import { resolveOrbitStagingDir } from "@orbit/config/node";
import {
  buildSanitizedSubprocessEnv,
  parsePackageManifestFile,
  resolveProjectBackend,
  resolveTrustedBackendExecutable,
  runTrustedBackendCommand,
} from "@orbit/dependencies";
import type { OrbitIndexStore } from "@orbit/indexer";
import { discoverPnpmStore } from "@orbit/shared-store";
import type { OfflineReadiness, Project } from "@orbit/types";

/**
 * Assesses offline installation readiness WITHOUT fetching packages from any network registry.
 * Strictly avoids declaring `OFFLINE_INSTALL_VERIFIED` from mere store directory existence.
 */
export async function assessOfflineReadiness(
  project: Project,
  options: {
    store?: OrbitIndexStore | null | undefined;
    explicitStoreDir?: string | undefined;
  } = {},
): Promise<OfflineReadiness> {
  const manifestRes = await parsePackageManifestFile(path.join(project.path, "package.json"));
  const backend = await resolveProjectBackend(
    project.path,
    manifestRes.manifest,
    project.lockfilePaths,
  );
  const hasLockfile = project.lockfilePaths.length > 0;
  const scripts = manifestRes.manifest?.scripts ?? {};
  const hasLifecycleScripts = Boolean(
    scripts["preinstall"] || scripts["install"] || scripts["postinstall"] || scripts["prepare"],
  );
  const missingEvidence: string[] = [];
  const warnings: string[] = [];

  if (hasLifecycleScripts) {
    warnings.push(
      "Project declares lifecycle scripts (preinstall/install/postinstall/prepare), which may require network access if executed.",
    );
  }

  if (backend !== "pnpm" && backend !== "npm" && backend !== "yarn-classic") {
    const rec: OfflineReadiness = {
      projectId: project.id,
      projectPath: project.path,
      backend,
      state: "OFFLINE_UNSUPPORTED",
      storePath: null,
      storeExists: false,
      hasLockfile,
      hasLifecycleScripts,
      lastVerifiedAt: null,
      missingEvidence: [`Offline verification unsupported for backend "${backend}".`],
      warnings,
    };
    if (options.store) {
      options.store.phase4.upsertOfflineReadiness(rec);
      await options.store.flush();
    }
    return rec;
  }

  if (!hasLockfile) {
    missingEvidence.push("Missing lockfile required for deterministic offline install.");
  }

  let storePath: string | null = options.explicitStoreDir ?? null;
  let storeExists = false;

  if (backend === "pnpm") {
    const discovered = await discoverPnpmStore({
      cwd: project.path,
      explicitStoreDir: options.explicitStoreDir,
      allowMutationProbe: false,
    });
    if (discovered) {
      storePath = discovered.identity.storePath;
      storeExists = discovered.exists;
    }
  }

  let state: OfflineReadiness["state"];
  if (!hasLockfile) {
    state = "MISSING_DEPENDENCIES";
  } else if (backend === "pnpm" && storeExists) {
    state = "CACHE_PRESENT";
    warnings.push(
      "Store directory exists, but full offline availability can only be confirmed via `orbit offline verify` in isolation.",
    );
  } else if (backend === "pnpm" && !storeExists) {
    state = "MISSING_DEPENDENCIES";
    missingEvidence.push("No local pnpm store detected yet.");
  } else {
    state = "UNKNOWN";
    warnings.push(
      "npm/yarn offline cache coverage cannot be guaranteed without running an isolated offline install.",
    );
  }

  const rec: OfflineReadiness = {
    projectId: project.id,
    projectPath: project.path,
    backend,
    state,
    storePath,
    storeExists,
    hasLockfile,
    hasLifecycleScripts,
    lastVerifiedAt: null,
    missingEvidence,
    warnings,
  };

  if (options.store) {
    options.store.phase4.upsertOfflineReadiness(rec);
    await options.store.flush();
  }
  return rec;
}

/**
 * Verifies real offline installability in an isolated Orbit staging directory using
 * `pnpm install --offline --frozen-lockfile --ignore-scripts --ignore-pnpmfile`
 * with zero silent fallback to online registry fetches.
 */
export async function verifyOfflineInIsolation(
  project: Project,
  options: {
    store?: OrbitIndexStore | null | undefined;
    explicitStoreDir?: string | undefined;
    extraEnv?: Record<string, string> | undefined;
    signal?: AbortSignal | undefined;
  } = {},
): Promise<OfflineReadiness> {
  const base = await assessOfflineReadiness(project, options);
  if (base.backend !== "pnpm" || !base.hasLockfile) {
    return base;
  }

  const resolved = await resolveTrustedBackendExecutable("pnpm");
  if (!resolved) {
    return {
      ...base,
      state: "OFFLINE_UNSUPPORTED",
      missingEvidence: [...base.missingEvidence, "Trusted pnpm executable missing."],
    };
  }

  const stagingRoot = resolveOrbitStagingDir();
  await fs.mkdir(stagingRoot, { recursive: true });
  const tempDir = await fs.mkdtemp(path.join(stagingRoot, "orbit-offline-"));
  try {
    await fs.copyFile(path.join(project.path, "package.json"), path.join(tempDir, "package.json"));
    const lockFile = project.lockfilePaths.find(
      (p) => path.basename(p).toLowerCase() === "pnpm-lock.yaml",
    );
    if (!lockFile) {
      return {
        ...base,
        state: "MISSING_DEPENDENCIES",
        missingEvidence: [...base.missingEvidence, "pnpm-lock.yaml missing."],
      };
    }
    await fs.copyFile(lockFile, path.join(tempDir, "pnpm-lock.yaml"));

    const args = [
      "install",
      "--offline",
      "--frozen-lockfile",
      "--ignore-scripts",
      "--ignore-pnpmfile",
    ];
    if (options.explicitStoreDir) {
      args.push("--store-dir", options.explicitStoreDir);
    }

    const env = buildSanitizedSubprocessEnv({
      backend: "pnpm",
      disableScripts: true,
      storeDir: options.explicitStoreDir,
      extraEnv: options.extraEnv,
    });

    const runRes = await runTrustedBackendCommand({
      resolved,
      args,
      cwd: tempDir,
      env,
      signal: options.signal,
      timeoutMs: 120_000,
    });

    const verified = runRes.exitCode === 0;
    const next: OfflineReadiness = {
      ...base,
      state: verified ? "OFFLINE_INSTALL_VERIFIED" : "MISSING_DEPENDENCIES",
      lastVerifiedAt: verified ? new Date().toISOString() : base.lastVerifiedAt,
      missingEvidence: verified
        ? []
        : [
            ...base.missingEvidence,
            `Offline install exited ${runRes.exitCode}: ${(runRes.stderr || runRes.stdout).trim().slice(0, 400)}`,
          ],
    };

    if (options.store) {
      options.store.phase4.upsertOfflineReadiness(next);
      await options.store.flush();
    }
    return next;
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true }).catch(() => undefined);
  }
}
