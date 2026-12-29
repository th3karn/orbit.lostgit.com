import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  authorizePlanExecution,
  createCleanupPlan,
  executeAuthorizedCleanupPlan,
  type PlanExecutionResult,
} from "@orbit/cleanup";
import { resolveOrbitManifestsDir } from "@orbit/config/node";
import {
  buildLockedRestoreCommand,
  checkGlobalExecutableVersion,
  inspectProjectRestorationPrereqs,
} from "@orbit/dependencies";
import type { OrbitIndexStore } from "@orbit/indexer";
import type { FaultInjector } from "@orbit/recovery";
import { readFilesystemIdentity } from "@orbit/storage";
import {
  HibernationManifestRecordSchema,
  ORBIT_PHASE3_SCHEMA_VERSION,
  OrbitError,
  type CleanupPlanV3,
  type HibernationManifestRecord,
  type HibernationMode,
  type Project,
  type RecoveryStrategy,
} from "@orbit/types";
import { evaluateRestorationReadiness } from "../readiness/analyzer.js";
import { reconcileProjectLifecycle, transitionProjectLifecycle } from "../state/machine.js";

function mapModeToFilter(mode: HibernationMode) {
  switch (mode) {
    case "DEPENDENCIES_ONLY":
      return { includeDependencies: true, includeCaches: false, includeBuildOutputs: false };
    case "CACHES_ONLY":
      return { includeDependencies: false, includeCaches: true, includeBuildOutputs: false };
    case "STANDARD":
      return { includeDependencies: true, includeCaches: true, includeBuildOutputs: false };
    case "CUSTOM":
      return { includeDependencies: true, includeCaches: true, includeBuildOutputs: true };
  }
}

export async function createAndPersistHibernationManifest(
  store: OrbitIndexStore,
  params: {
    operationId: string;
    project: Project;
    allWorkspaceProjects?: readonly Project[] | undefined;
    mode: HibernationMode;
    removedRelativePaths: string[];
    quarantineIds: string[];
  },
): Promise<HibernationManifestRecord> {
  const { project } = params;
  const readiness = await evaluateRestorationReadiness(store, project);
  const prereqs = await inspectProjectRestorationPrereqs(project.path);
  const cmdSpec = buildLockedRestoreCommand(project.packageManager, {
    lockfilePaths: project.lockfilePaths,
    yarnMajorVersion: prereqs.yarnMajorVersion,
    disableScripts: true,
  });

  let pmVersion: string | null = null;
  if (project.packageManager !== "unknown") {
    const check = await checkGlobalExecutableVersion(project.packageManager);
    pmVersion = check.version;
  }

  const rootIdentity = (await readFilesystemIdentity(project.path)).identityKey;
  const allProjects = params.allWorkspaceProjects ?? [project];
  const memberPaths = allProjects
    .filter((p) => p.workspaceMembership.rootProjectId === project.id)
    .map((p) => p.path);

  const manifest: HibernationManifestRecord = {
    schemaVersion: ORBIT_PHASE3_SCHEMA_VERSION,
    manifestId: `hman_${crypto.randomBytes(6).toString("hex")}`,
    operationId: params.operationId,
    projectId: project.id,
    projectName: project.name,
    originalProjectPath: project.path,
    projectIdentity: rootIdentity,
    packageManager: project.packageManager,
    packageManagerVersion: pmVersion,
    nodeVersion: process.version,
    nodeEngines: project.nodeEngines,
    platform: process.platform,
    arch: process.arch,
    workspaceRootPath: project.workspaceMembership.rootPath,
    workspaceMemberPaths: memberPaths,
    manifestFingerprint: readiness.manifestFingerprint,
    lockfileFingerprint: readiness.lockfileFingerprint,
    hasLocalFileDeps: readiness.hasWorkspaceLocalDeps,
    hasPackageManagerConfigFiles: prereqs.hasPmConfigFiles,
    hasEnvFilePresence: prereqs.hasEnvFiles,
    hasNativeModules: readiness.hasNativeModules,
    selectedMode: params.mode,
    removedRelativePaths: params.removedRelativePaths,
    quarantineIds: params.quarantineIds,
    recommendedRestoreExecutable: cmdSpec.executable,
    recommendedRestoreArgs: cmdSpec.args,
    readiness: readiness.readiness,
    limitations: [...readiness.limitations, ...cmdSpec.warnings],
    createdAt: new Date().toISOString(),
  };

  HibernationManifestRecordSchema.parse(manifest);
  store.phase3.saveHibernationManifest(manifest);

  // Also persist structured secret-free manifest copy inside Orbit AppData manifests/ directory
  const manifestsDir = resolveOrbitManifestsDir();
  await fs.mkdir(manifestsDir, { recursive: true });
  const manifestFilePath = path.join(manifestsDir, `${manifest.manifestId}.json`);
  await fs.writeFile(manifestFilePath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  await store.flush();
  return manifest;
}

export async function planProjectHibernation(
  store: OrbitIndexStore,
  params: {
    project: Project;
    allWorkspaceProjects?: readonly Project[] | undefined;
    mode?: HibernationMode | undefined;
    recoveryStrategy?: RecoveryStrategy | undefined;
  },
): Promise<{
  plan: CleanupPlanV3;
  affectedWorkspaceMembers: Project[];
}> {
  const mode = params.mode ?? "STANDARD";
  const allProjects = params.allWorkspaceProjects ?? [params.project];
  const affectedMembers = allProjects.filter(
    (p) => p.workspaceMembership.rootProjectId === params.project.id,
  );

  const plan = await createCleanupPlan(store, {
    projects: [params.project],
    allWorkspaceProjects: allProjects,
    operationType: "hibernate",
    hibernationMode: mode,
    recoveryStrategy: params.recoveryStrategy,
    classificationOptions: mapModeToFilter(mode),
  });

  return {
    plan,
    affectedWorkspaceMembers: affectedMembers,
  };
}

export async function executeProjectHibernation(
  store: OrbitIndexStore,
  params: {
    project: Project;
    plan: CleanupPlanV3;
    confirmPlanId: string;
    authorizedBy?: "interactive-confirm" | "explicit-non-interactive" | undefined;
    permanentDeletionAcknowledged?: boolean | undefined;
    workspaceMembersAcknowledged?: boolean | undefined;
    allWorkspaceProjects?: readonly Project[] | undefined;
    quarantineBaseOverride?: string | undefined;
    signal?: AbortSignal | undefined;
    faultInjector?: FaultInjector | undefined;
    onProgress?: ((msg: string) => void) | undefined;
  },
): Promise<{
  execution: PlanExecutionResult;
  manifest: HibernationManifestRecord;
  finalState: string;
}> {
  const allProjects = params.allWorkspaceProjects ?? [params.project];
  if (params.project.workspaceMembership.isWorkspaceRoot) {
    const members = allProjects.filter(
      (p) => p.workspaceMembership.rootProjectId === params.project.id,
    );
    if (members.length > 0 && !params.workspaceMembersAcknowledged) {
      throw new OrbitError({
        code: "INVALID_ARGUMENT",
        message: `Hibernating workspace root "${params.project.name}" affects ${members.length} workspace member(s); explicit workspace-scope approval is required.`,
        operation: "hibernate",
      });
    }
  }

  // Record fingerprint baselines before mutating
  const retainedChecks: Array<{ file: string; presentBefore: boolean }> = [];
  for (const keepFile of [
    "package.json",
    ...params.project.lockfilePaths.map((l) => path.basename(l)),
  ]) {
    const existsBefore = await readFilesystemIdentity(path.join(params.project.path, keepFile));
    retainedChecks.push({ file: keepFile, presentBefore: existsBefore.exists });
  }

  const auth = await authorizePlanExecution(store, params.plan, {
    confirmPlanId: params.confirmPlanId,
    authorizedBy: params.authorizedBy ?? "explicit-non-interactive",
    permanentDeletionAcknowledged: params.permanentDeletionAcknowledged,
    liveProjects: allProjects,
  });

  await reconcileProjectLifecycle(store, params.project);

  await transitionProjectLifecycle(store, {
    projectId: params.project.id,
    canonicalPath: params.project.canonicalPath ?? params.project.path,
    to: "HIBERNATING",
    reason: `Executing hibernation plan ${params.plan.planId}`,
    evidence: [`Mode: ${params.plan.hibernationMode ?? "STANDARD"}`],
  });

  const execution = await executeAuthorizedCleanupPlan(store, {
    plan: params.plan,
    authorization: auth,
    liveProjects: allProjects,
    quarantineBaseOverride: params.quarantineBaseOverride,
    signal: params.signal,
    faultInjector: params.faultInjector,
    onProgress: params.onProgress,
  });

  // Verify retained project content remained intact
  for (const item of retainedChecks) {
    if (item.presentBefore) {
      const checkAfter = await readFilesystemIdentity(path.join(params.project.path, item.file));
      if (!checkAfter.exists) {
        await transitionProjectLifecycle(store, {
          projectId: params.project.id,
          canonicalPath: params.project.canonicalPath ?? params.project.path,
          to: "RECOVERY_REQUIRED",
          reason: `Protected manifest/lockfile missing after hibernation: ${item.file}`,
          evidence: [item.file],
        });
        throw new OrbitError({
          code: "FILESYSTEM_ERROR",
          message: `Critical integrity check failed: "${item.file}" vanished during hibernation.`,
          operation: "hibernate-verify",
        });
      }
    }
  }

  const succeeded = execution.outcomes.filter((o) => o.status === "SUCCESS");
  const quarantineIds = succeeded
    .map((o) => o.quarantineEntry?.quarantineId)
    .filter((id): id is string => Boolean(id));

  const manifestOpId = `hib_${crypto.randomBytes(6).toString("hex")}`;
  const manifest = await createAndPersistHibernationManifest(store, {
    operationId: manifestOpId,
    project: params.project,
    allWorkspaceProjects: allProjects,
    mode: params.plan.hibernationMode ?? "STANDARD",
    removedRelativePaths: succeeded.map((o) => o.relativePath),
    quarantineIds,
  });

  const finalState =
    execution.status === "COMPLETED" && succeeded.length > 0
      ? ("HIBERNATED" as const)
      : execution.status === "PARTIALLY_COMPLETED"
        ? ("PARTIALLY_HIBERNATED" as const)
        : succeeded.length === 0
          ? ("FAILED" as const)
          : ("HIBERNATED" as const);

  await transitionProjectLifecycle(store, {
    projectId: params.project.id,
    canonicalPath: params.project.canonicalPath ?? params.project.path,
    to: finalState,
    operationId: manifestOpId,
    reason: `Hibernation finished with plan status ${execution.status} (${os.hostname()})`,
    evidence: succeeded.map((s) => s.relativePath),
    markHibernatedAt: finalState === "HIBERNATED",
  });

  return {
    execution,
    manifest,
    finalState,
  };
}
