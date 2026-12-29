import fs from "node:fs/promises";
import path from "node:path";
import { resolveOrbitStagingDir } from "@orbit/config/node";
import {
  buildDependencyGraphFromLockfile,
  buildSanitizedSubprocessEnv,
  compareDependencyGraphs,
  parsePackageManifestFile,
  resolveTrustedBackendExecutable,
  runTrustedBackendCommand,
} from "@orbit/dependencies";
import type { OrbitIndexStore } from "@orbit/indexer";
import {
  OrbitError,
  type DependencyGraphDifference,
  type MigrationPlan,
  type Project,
} from "@orbit/types";
import {
  validateMigrationPlanFreshness,
  type MigrationFaultInjector,
} from "../planning/planner.js";

export interface StagingResult {
  migrationPlanId: string;
  stagingPath: string;
  stagedLockfilePath: string;
  differences: DependencyGraphDifference[];
  installSuccess: boolean;
  warnings: string[];
  criticalDifferencesCount: number;
}

/**
 * Stages `npm -> pnpm` migration inside an Orbit-owned disposable staging folder (Stages A–J).
 * Strictly copies only `package.json`, npm lockfile, and approved non-secret config —
 * NEVER copies `.env*`, credentials, existing `node_modules`, or external symlinks, and
 * NEVER modifies the original source project.
 */
export async function stageMigrationInIsolation(
  store: OrbitIndexStore,
  params: {
    plan: MigrationPlan;
    project: Project;
    explicitStoreDir?: string | undefined;
    registryUrl?: string | undefined;
    extraEnv?: Record<string, string> | undefined;
    signal?: AbortSignal | undefined;
    faultInjector?: MigrationFaultInjector | undefined;
  },
): Promise<StagingResult> {
  const { plan, project } = params;
  const fresh = await validateMigrationPlanFreshness(store, plan, project);
  if (!fresh.valid) {
    throw new OrbitError({
      code: "STALE_PLAN",
      message: fresh.reason ?? "Migration plan is stale.",
      operation: "migrate-stage",
    });
  }

  const resolvedPnpm = await resolveTrustedBackendExecutable("pnpm");
  if (!resolvedPnpm) {
    throw new OrbitError({
      code: "PACKAGE_MANAGER_CONFLICT",
      message: "Trusted global pnpm executable not found; cannot stage migration.",
      operation: "migrate-stage",
    });
  }

  if (params.faultInjector) {
    await params.faultInjector("during-staging", plan.migrationPlanId);
  }

  const stagingBase = resolveOrbitStagingDir();
  await fs.mkdir(stagingBase, { recursive: true });
  const stagingPath = path.join(stagingBase, plan.migrationPlanId);
  await fs.rm(stagingPath, { recursive: true, force: true });
  await fs.mkdir(stagingPath, { recursive: true });

  const warnings: string[] = [];
  const effectiveStoreDir = params.explicitStoreDir;

  // Stage B: copy only package.json + npm lockfile (never .env*, credentials, or node_modules)
  await fs.copyFile(
    path.join(project.path, "package.json"),
    path.join(stagingPath, "package.json"),
  );
  const srcLock = project.lockfilePaths.find((p) => {
    const base = path.basename(p).toLowerCase();
    return base === "package-lock.json" || base === "npm-shrinkwrap.json";
  });
  if (!srcLock) {
    throw new OrbitError({
      code: "UNSAFE_CANDIDATE",
      message: "Source npm lockfile is missing; staging aborted.",
      operation: "migrate-stage",
    });
  }
  const destLock = path.join(stagingPath, path.basename(srcLock));
  await fs.copyFile(srcLock, destLock);

  const env = buildSanitizedSubprocessEnv({
    backend: "pnpm",
    disableScripts: true,
    storeDir: effectiveStoreDir,
    extraEnv: params.extraEnv,
  });

  // Stage D: run `pnpm import` inside isolated staging directory only
  if (params.faultInjector) {
    await params.faultInjector("during-lockfile-import", stagingPath);
  }

  const importArgs = ["import", "--ignore-workspace"];
  if (effectiveStoreDir) importArgs.push("--store-dir", effectiveStoreDir);
  if (params.registryUrl) importArgs.push("--registry", params.registryUrl);

  const importRes = await runTrustedBackendCommand({
    resolved: resolvedPnpm,
    args: importArgs,
    cwd: stagingPath,
    env,
    signal: params.signal,
    timeoutMs: 180_000,
  });

  if (importRes.exitCode !== 0) {
    throw new OrbitError({
      code: "FILESYSTEM_ERROR",
      message: `Staged \`pnpm import\` failed (exit ${importRes.exitCode}): ${(importRes.stderr || importRes.stdout).trim().slice(0, 400)}`,
      operation: "migrate-stage",
    });
  }

  const stagedLockfilePath = path.join(stagingPath, "pnpm-lock.yaml");
  try {
    await fs.lstat(stagedLockfilePath);
  } catch {
    throw new OrbitError({
      code: "FILESYSTEM_ERROR",
      message: "Staged `pnpm import` exited 0 but did not produce pnpm-lock.yaml.",
      operation: "migrate-stage",
    });
  }

  // Stage E: compare semantic dependency graphs (never raw lockfile text alone)
  const manifestRes = await parsePackageManifestFile(path.join(project.path, "package.json"));
  const [fromGraph, toGraph] = await Promise.all([
    buildDependencyGraphFromLockfile({
      projectId: project.id,
      projectName: project.name,
      projectPath: project.path,
      backend: "npm",
      manifest: manifestRes.manifest,
      lockfilePath: srcLock,
    }),
    buildDependencyGraphFromLockfile({
      projectId: project.id,
      projectName: project.name,
      projectPath: stagingPath,
      backend: "pnpm",
      manifest: manifestRes.manifest,
      lockfilePath: stagedLockfilePath,
    }),
  ]);
  const differences = compareDependencyGraphs(fromGraph, toGraph);
  const criticalCount = differences.filter((d) => d.severity === "critical").length;
  if (criticalCount > 0) {
    warnings.push(
      `Semantic graph comparison detected ${criticalCount} critical difference(s); review diff before applying.`,
    );
  }

  // Stage F: isolated frozen install with scripts & hooks disabled
  if (params.faultInjector) {
    await params.faultInjector("during-staged-install", stagingPath);
  }

  const installArgs = [
    "install",
    "--frozen-lockfile",
    "--ignore-scripts",
    "--ignore-pnpmfile",
    "--ignore-workspace",
  ];
  if (effectiveStoreDir) installArgs.push("--store-dir", effectiveStoreDir);
  if (params.registryUrl) installArgs.push("--registry", params.registryUrl);

  const instRes = await runTrustedBackendCommand({
    resolved: resolvedPnpm,
    args: installArgs,
    cwd: stagingPath,
    env,
    signal: params.signal,
    timeoutMs: 240_000,
  });

  const installSuccess = instRes.exitCode === 0 && !instRes.cancelled && !instRes.timedOut;
  if (!installSuccess) {
    warnings.push(
      `Staged frozen install exited ${instRes.exitCode}: ${(instRes.stderr || instRes.stdout).trim().slice(0, 400)}`,
    );
  }

  store.phase4.saveDependencyGraph(fromGraph);
  store.phase4.saveDependencyGraph(toGraph);
  const updatedPlan: MigrationPlan = {
    ...plan,
    status: installSuccess ? "STAGED" : "FAILED",
    stagingPath,
    stagedDifferences: differences,
  };
  store.phase4.saveMigrationPlan(updatedPlan);
  await store.flush();

  return {
    migrationPlanId: plan.migrationPlanId,
    stagingPath,
    stagedLockfilePath,
    differences,
    installSuccess,
    warnings,
    criticalDifferencesCount: criticalCount,
  };
}
