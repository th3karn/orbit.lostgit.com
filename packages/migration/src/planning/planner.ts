import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { computeWorkspacePlanFingerprint } from "@orbit/cleanup";
import { assessProjectMigrationCompatibility, probeBackendVersion } from "@orbit/dependencies";
import type { OrbitIndexStore } from "@orbit/indexer";
import { getActiveMaintenancePolicy } from "@orbit/policies";
import { comparePathVolumes, discoverPnpmStore } from "@orbit/shared-store";
import { readFilesystemIdentity } from "@orbit/storage";
import {
  ORBIT_PHASE4_SCHEMA_VERSION,
  OrbitError,
  type MigrationPlan,
  type Project,
} from "@orbit/types";

export type MigrationFaultPoint =
  | "before-migration-journal"
  | "during-config-backup"
  | "during-staging"
  | "during-lockfile-import"
  | "during-staged-install"
  | "after-quarantine-original"
  | "before-target-lockfile-write"
  | "after-target-config-change"
  | "during-final-install"
  | "before-migration-commit"
  | "during-rollback"
  | "during-restart";

export type MigrationFaultInjector = (
  point: MigrationFaultPoint,
  detail?: string,
) => Promise<void> | void;

export async function sha256File(filePath: string): Promise<string | null> {
  try {
    const buf = await fs.readFile(filePath);
    return crypto.createHash("sha256").update(buf).digest("hex");
  } catch {
    return null;
  }
}

export function computeMigrationPlanDigest(
  plan: Pick<
    MigrationPlan,
    | "migrationPlanId"
    | "projectId"
    | "projectPath"
    | "projectIdentity"
    | "sourceBackend"
    | "targetBackend"
    | "manifestFingerprint"
    | "lockfileFingerprint"
    | "policyFingerprint"
    | "targetStorePath"
    | "createdAt"
    | "expiresAt"
  >,
): string {
  return crypto
    .createHash("sha256")
    .update(
      JSON.stringify({
        migrationPlanId: plan.migrationPlanId,
        projectId: plan.projectId,
        projectPath: plan.projectPath,
        projectIdentity: plan.projectIdentity,
        sourceBackend: plan.sourceBackend,
        targetBackend: plan.targetBackend,
        manifestFingerprint: plan.manifestFingerprint,
        lockfileFingerprint: plan.lockfileFingerprint,
        policyFingerprint: plan.policyFingerprint,
        targetStorePath: plan.targetStorePath,
        createdAt: plan.createdAt,
        expiresAt: plan.expiresAt,
      }),
    )
    .digest("hex");
}

/**
 * Creates an immutable, digested `npm -> pnpm` migration plan without modifying the source project.
 */
export async function createMigrationPlan(
  store: OrbitIndexStore,
  params: {
    project: Project;
    allWorkspaceProjects?: readonly Project[] | undefined;
    explicitStoreDir?: string | undefined;
    ttlSeconds?: number | undefined;
  },
): Promise<MigrationPlan> {
  const { project } = params;
  const allProjects = params.allWorkspaceProjects ?? [project];
  const assessment = await assessProjectMigrationCompatibility(project, allProjects);

  if (assessment.compatibility === "BLOCKED" || assessment.compatibility === "UNSUPPORTED") {
    throw new OrbitError({
      code: "UNSAFE_CANDIDATE",
      message: `Migration plan blocked (${assessment.compatibility}): ${assessment.risks
        .filter((r) => r.severity === "blocker")
        .map((r) => r.message)
        .join(" ")}`,
      operation: "migrate-plan",
    });
  }

  if (assessment.sourceBackend === "pnpm") {
    throw new OrbitError({
      code: "INVALID_ARGUMENT",
      message: `Project "${project.name}" already uses pnpm; no migration needed.`,
      operation: "migrate-plan",
    });
  }

  const [sourceVer, targetVer, discoveredStore, rootId] = await Promise.all([
    probeBackendVersion(assessment.sourceBackend, project.path),
    probeBackendVersion("pnpm", project.path),
    discoverPnpmStore({
      cwd: project.path,
      explicitStoreDir: params.explicitStoreDir,
      allowMutationProbe: false,
    }),
    readFilesystemIdentity(project.path),
  ]);

  const policy = getActiveMaintenancePolicy(store);
  const protections = store.phase3.listProtections();
  const policyFingerprint = await computeWorkspacePlanFingerprint({
    projects: [project],
    policyJson: JSON.stringify(policy),
    protectionsJson: JSON.stringify(protections),
  });

  const manifestFingerprint =
    (await sha256File(path.join(project.path, "package.json"))) ?? "MISSING";
  const npmLock = project.lockfilePaths.find((p) => {
    const base = path.basename(p).toLowerCase();
    return base === "package-lock.json" || base === "npm-shrinkwrap.json";
  });
  const lockfileFingerprint = npmLock ? ((await sha256File(npmLock)) ?? "MISSING") : "MISSING";

  let targetStoreSameVolume: boolean | null = null;
  if (discoveredStore?.identity.storePath) {
    targetStoreSameVolume = (
      await comparePathVolumes(project.path, discoveredStore.identity.storePath)
    ).sameVolume;
  }

  const createdAt = new Date().toISOString();
  const expiresAt = new Date(Date.now() + (params.ttlSeconds ?? 3600) * 1000).toISOString();
  const migrationPlanId = `mplan_${crypto.randomBytes(8).toString("hex")}`;
  const estStagingBytes = BigInt(Math.max(0, project.logicalDependencyBytes ?? 0)) + 1_048_576n;

  const base: Omit<MigrationPlan, "planDigest"> = {
    schemaVersion: ORBIT_PHASE4_SCHEMA_VERSION,
    migrationPlanId,
    status: "PLANNED",
    projectId: project.id,
    projectName: project.name,
    projectPath: project.path,
    projectIdentity: rootId.identityKey,
    sourceBackend: assessment.sourceBackend,
    sourceVersion: sourceVer.version,
    targetBackend: "pnpm",
    targetVersion: targetVer.version,
    workspaceRootPath: project.workspaceMembership.rootPath,
    workspaceMemberPaths: assessment.affectedWorkspaceMembers,
    compatibility: assessment.compatibility,
    risks: assessment.risks,
    targetStorePath: discoveredStore?.identity.storePath ?? params.explicitStoreDir ?? null,
    targetStoreSameVolume,
    recommendedImportMethod: targetStoreSameVolume === false ? "copy" : "auto",
    manifestFingerprint,
    lockfileFingerprint,
    policyFingerprint,
    proposedChanges: [
      "Backup original package.json, npm lockfile, and .npmrc into Orbit AppData migration-backups/",
      "Quarantine existing node_modules atomically on the same volume via Phase 03 recovery engine",
      "Write staged pnpm-lock.yaml into project root (preserving package-lock.json untouched unless separately removed)",
      "Run final real-location pnpm install --frozen-lockfile --ignore-scripts --ignore-pnpmfile",
    ],
    proposedCommands: [
      "pnpm import (inside isolated staging directory)",
      "pnpm install --frozen-lockfile --ignore-scripts --ignore-pnpmfile",
    ],
    requiresNetwork: true,
    requiresScriptReview: assessment.hasPostinstallScripts || assessment.hasNativeIndicators,
    stagingPath: null,
    stagedDifferences: [],
    estimatedStagingBytes: estStagingBytes.toString(10),
    rollbackStrategy: "exact-file-backup-plus-same-volume-quarantine",
    createdAt,
    expiresAt,
  };

  const plan: MigrationPlan = {
    ...base,
    planDigest: computeMigrationPlanDigest(base),
  };

  store.phase4.saveMigrationPlan(plan);
  await store.flush();
  return plan;
}

export async function validateMigrationPlanFreshness(
  store: OrbitIndexStore,
  plan: MigrationPlan,
  project: Project,
): Promise<{ valid: boolean; reason: string | null }> {
  if (
    plan.status === "COMPLETED" ||
    plan.status === "CANCELLED" ||
    plan.status === "INVALIDATED" ||
    plan.status === "EXPIRED" ||
    plan.status === "ROLLED_BACK"
  ) {
    return {
      valid: false,
      reason: `Migration plan ${plan.migrationPlanId} cannot run in status "${plan.status}".`,
    };
  }

  const expectedDigest = computeMigrationPlanDigest(plan);
  if (expectedDigest !== plan.planDigest) {
    store.phase4.updateMigrationPlanStatus(plan.migrationPlanId, "INVALIDATED");
    await store.flush();
    return {
      valid: false,
      reason: "Migration plan digest mismatch; plan was tampered or corrupted.",
    };
  }

  if (Date.now() > Date.parse(plan.expiresAt)) {
    store.phase4.updateMigrationPlanStatus(plan.migrationPlanId, "EXPIRED");
    await store.flush();
    return { valid: false, reason: `Migration plan expired at ${plan.expiresAt}.` };
  }

  const liveManifest = (await sha256File(path.join(project.path, "package.json"))) ?? "MISSING";
  if (liveManifest !== plan.manifestFingerprint) {
    store.phase4.updateMigrationPlanStatus(plan.migrationPlanId, "INVALIDATED");
    await store.flush();
    return {
      valid: false,
      reason: "Project package.json changed since migration plan was generated.",
    };
  }

  const npmLock = project.lockfilePaths.find((p) => {
    const base = path.basename(p).toLowerCase();
    return base === "package-lock.json" || base === "npm-shrinkwrap.json";
  });
  const liveLock = npmLock ? ((await sha256File(npmLock)) ?? "MISSING") : "MISSING";
  if (liveLock !== plan.lockfileFingerprint) {
    store.phase4.updateMigrationPlanStatus(plan.migrationPlanId, "INVALIDATED");
    await store.flush();
    return {
      valid: false,
      reason: "Project npm lockfile changed since migration plan was generated.",
    };
  }

  const policy = getActiveMaintenancePolicy(store);
  const protections = store.phase3.listProtections();
  const livePolicyFp = await computeWorkspacePlanFingerprint({
    projects: [project],
    policyJson: JSON.stringify(policy),
    protectionsJson: JSON.stringify(protections),
  });
  if (livePolicyFp !== plan.policyFingerprint) {
    store.phase4.updateMigrationPlanStatus(plan.migrationPlanId, "INVALIDATED");
    await store.flush();
    return {
      valid: false,
      reason: "Protection rules or policies changed since migration plan was generated.",
    };
  }

  return { valid: true, reason: null };
}
