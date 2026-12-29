import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import type { OrbitIndexStore } from "@orbit/indexer";
import { getActiveMaintenancePolicy } from "@orbit/policies";
import type {
  ClassifiedCleanupCandidate,
  CleanupPlanV3,
  HibernationMode,
  Project,
  RecoveryStrategy,
} from "@orbit/types";
import {
  classifyProjectCleanupCandidates,
  type ClassificationFilterOptions,
} from "../classification/classifier.js";

export async function fingerprintProjectManifestAndLockfiles(project: Project): Promise<string> {
  const hash = crypto.createHash("sha256");
  const files = [path.join(project.path, "package.json"), ...[...project.lockfilePaths].sort()];
  for (const f of files) {
    hash.update(f);
    try {
      const content = await fs.readFile(f);
      hash.update(content);
    } catch {
      hash.update("MISSING");
    }
  }
  return hash.digest("hex");
}

export function computeCleanupPlanDigest(
  plan: Pick<
    CleanupPlanV3,
    | "planId"
    | "createdAt"
    | "expiresAt"
    | "operationType"
    | "recoveryStrategy"
    | "projectIds"
    | "policyFingerprint"
    | "candidates"
  >,
): string {
  const canonical = JSON.stringify({
    planId: plan.planId,
    createdAt: plan.createdAt,
    expiresAt: plan.expiresAt,
    operationType: plan.operationType,
    recoveryStrategy: plan.recoveryStrategy,
    projectIds: plan.projectIds,
    policyFingerprint: plan.policyFingerprint,
    candidates: plan.candidates.map((c) => ({
      id: c.candidateId,
      root: c.projectRootPath,
      rootId: c.projectRootIdentity,
      rel: c.relativePath,
      candId: c.candidateIdentity,
      bytes: c.logicalBytes,
    })),
  });
  return crypto.createHash("sha256").update(canonical).digest("hex");
}

export async function computeWorkspacePlanFingerprint(params: {
  projects: readonly Project[];
  policyJson: string;
  protectionsJson: string;
}): Promise<string> {
  const hash = crypto.createHash("sha256");
  hash.update(params.policyJson);
  hash.update(params.protectionsJson);
  const sortedProjects = [...params.projects].sort((a, b) => a.id.localeCompare(b.id));
  for (const p of sortedProjects) {
    hash.update(p.id);
    hash.update(await fingerprintProjectManifestAndLockfiles(p));
  }
  return hash.digest("hex");
}

export interface CreateCleanupPlanInput {
  projects: readonly Project[];
  allWorkspaceProjects?: readonly Project[] | undefined;
  operationType: CleanupPlanV3["operationType"];
  hibernationMode?: HibernationMode | null | undefined;
  classificationOptions?: ClassificationFilterOptions | undefined;
  recoveryStrategy?: RecoveryStrategy | undefined;
  ttlSeconds?: number | undefined;
}

/**
 * Generates and persists an immutable, read-only dry-run cleanup plan bound to live manifests,
 * lockfiles, protections, and filesystem identities. Never touches project files.
 */
export async function createCleanupPlan(
  store: OrbitIndexStore,
  input: CreateCleanupPlanInput,
): Promise<CleanupPlanV3> {
  const policy = getActiveMaintenancePolicy(store);
  const protections = store.phase3.listProtections();
  const recoveryStrategy: RecoveryStrategy =
    input.recoveryStrategy ??
    (policy.defaultStrategy === "same-volume-quarantine"
      ? "same-volume-quarantine"
      : "permanent-delete");

  const allProjects = input.allWorkspaceProjects ?? input.projects;
  const dedupedProjects = Array.from(new Map(input.projects.map((p) => [p.id, p])).values());
  const eligible: ClassifiedCleanupCandidate[] = [];
  const excluded: ClassifiedCleanupCandidate[] = [];
  const seenTargets = new Set<string>();

  for (const proj of dedupedProjects) {
    const cands = await classifyProjectCleanupCandidates({
      project: proj,
      allProjects,
      protections,
      policy,
      options: {
        ...input.classificationOptions,
        recoveryStrategy,
      },
    });
    for (const c of cands) {
      if (seenTargets.has(c.targetPath)) continue;
      seenTargets.add(c.targetPath);
      if (c.eligible) eligible.push(c);
      else excluded.push(c);
    }
  }

  let totalLogical = 0n;
  let totalReclaimable = 0n;
  let allReclaimableKnown = true;
  for (const item of eligible) {
    totalLogical += BigInt(item.logicalBytes);
    if (item.estimatedReclaimableBytes === null) {
      allReclaimableKnown = false;
    } else {
      totalReclaimable += BigInt(item.estimatedReclaimableBytes);
    }
  }

  const now = new Date();
  const ttlSec = Math.max(30, Math.min(86_400, input.ttlSeconds ?? 1800));
  const expiresAt = new Date(now.getTime() + ttlSec * 1000).toISOString();
  const planId = `plan_${crypto.randomBytes(8).toString("hex")}`;

  const policyFingerprint = await computeWorkspacePlanFingerprint({
    projects: dedupedProjects,
    policyJson: JSON.stringify(policy),
    protectionsJson: JSON.stringify(protections),
  });

  const requiredConfirmations = [
    `Explicitly apply plan ${planId}`,
    recoveryStrategy === "permanent-delete"
      ? "Explicitly confirm PERMANENT irreversible deletion (files will NOT go to quarantine)"
      : "Confirm same-volume quarantine (reclaim physical disk space later via explicit recovery purge)",
  ];

  const warnings: string[] = [];
  if (recoveryStrategy === "same-volume-quarantine") {
    warnings.push(
      "Same-volume quarantine isolates targets safely but retains physical blocks until an explicitly authorized purge.",
    );
  }
  if (excluded.length > 0) {
    warnings.push(
      `${excluded.length} candidate(s) excluded by protection, lockfile, or safety rules.`,
    );
  }

  const basePlan = {
    planId,
    createdAt: now.toISOString(),
    expiresAt,
    operationType: input.operationType,
    recoveryStrategy,
    projectIds: dedupedProjects.map((p) => p.id),
    policyFingerprint,
    candidates: eligible,
  };

  const plan: CleanupPlanV3 = {
    schemaVersion: "3.0.0",
    ...basePlan,
    planDigest: computeCleanupPlanDigest(basePlan),
    hibernationMode: input.hibernationMode ?? null,
    status: "DRY_RUN",
    affectedRootPaths: dedupedProjects.map((p) => p.path),
    excludedCandidates: excluded,
    totalEligibleLogicalBytes: totalLogical.toString(10),
    estimatedReclaimableBytes: allReclaimableKnown ? totalReclaimable.toString(10) : null,
    requiredConfirmations,
    warnings,
    limitations: [
      "Plans become invalid automatically if lockfiles, package manifests, protection policies, or target filesystem identities change.",
    ],
    dryRunOnly: true,
  };

  store.phase3.saveCleanupPlan(plan);
  await store.flush();
  return plan;
}
