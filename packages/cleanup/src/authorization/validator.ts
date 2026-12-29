import crypto from "node:crypto";
import type { OrbitIndexStore } from "@orbit/indexer";
import { getActiveMaintenancePolicy } from "@orbit/policies";
import {
  OrbitError,
  type CleanupAuthorization,
  type CleanupPlanV3,
  type Project,
} from "@orbit/types";
import { computeCleanupPlanDigest, computeWorkspacePlanFingerprint } from "../planning/planner.js";
import { validateCandidateContainment } from "../validation/containment.js";

export interface PlanValidationResult {
  valid: boolean;
  staleReason: string | null;
}

/**
 * Revalidates a persisted local plan against its cryptographic digest, expiration timestamp,
 * active protection/policy rules, manifests/lockfiles, and candidate filesystem identities.
 */
export async function validateStoredPlanIntegrity(
  store: OrbitIndexStore,
  plan: CleanupPlanV3,
  liveProjects?: readonly Project[],
): Promise<PlanValidationResult> {
  if (
    plan.status === "CANCELLED" ||
    plan.status === "COMPLETED" ||
    plan.status === "EXPIRED" ||
    plan.status === "INVALIDATED"
  ) {
    return {
      valid: false,
      staleReason: `Plan ${plan.planId} cannot execute in status "${plan.status}".`,
    };
  }

  const expectedDigest = computeCleanupPlanDigest(plan);
  if (expectedDigest !== plan.planDigest) {
    store.phase3.updatePlanStatus(plan.planId, "INVALIDATED");
    await store.flush();
    return {
      valid: false,
      staleReason: `Plan ${plan.planId} digest mismatch; plan payload was modified or corrupted.`,
    };
  }

  if (Date.now() > Date.parse(plan.expiresAt)) {
    store.phase3.updatePlanStatus(plan.planId, "EXPIRED");
    await store.flush();
    return {
      valid: false,
      staleReason: `Plan ${plan.planId} expired at ${plan.expiresAt}; generate a fresh dry-run plan.`,
    };
  }

  if (liveProjects && liveProjects.length > 0) {
    const policy = getActiveMaintenancePolicy(store);
    const protections = store.phase3.listProtections();
    const scoped = liveProjects.filter((p) => plan.projectIds.includes(p.id));
    if (scoped.length !== plan.projectIds.length) {
      store.phase3.updatePlanStatus(plan.planId, "INVALIDATED");
      await store.flush();
      return {
        valid: false,
        staleReason: "One or more scoped projects are no longer present in the workspace.",
      };
    }

    const liveFingerprint = await computeWorkspacePlanFingerprint({
      projects: scoped,
      policyJson: JSON.stringify(policy),
      protectionsJson: JSON.stringify(protections),
    });
    if (liveFingerprint !== plan.policyFingerprint) {
      store.phase3.updatePlanStatus(plan.planId, "INVALIDATED");
      await store.flush();
      return {
        valid: false,
        staleReason:
          "Project manifests, lockfiles, protections, or policies changed since this plan was generated.",
      };
    }
  }

  for (const cand of plan.candidates) {
    const containment = await validateCandidateContainment({
      projectRootPath: cand.projectRootPath,
      relativePath: cand.relativePath,
      expectedRootIdentity: cand.projectRootIdentity,
      expectedCandidateIdentity: cand.candidateIdentity,
    });
    if (!containment.valid) {
      store.phase3.updatePlanStatus(plan.planId, "INVALIDATED");
      await store.flush();
      return {
        valid: false,
        staleReason: `Candidate ${cand.relativePath} failed live containment validation: ${containment.reason}`,
      };
    }
  }

  return { valid: true, staleReason: null };
}

export async function authorizePlanExecution(
  store: OrbitIndexStore,
  plan: CleanupPlanV3,
  params: {
    confirmPlanId: string;
    authorizedBy: CleanupAuthorization["authorizedBy"];
    permanentDeletionAcknowledged?: boolean | undefined;
    liveProjects?: readonly Project[] | undefined;
  },
): Promise<CleanupAuthorization> {
  if (params.confirmPlanId.trim() !== plan.planId) {
    throw new OrbitError({
      code: "AUTHORIZATION_REQUIRED",
      message: `Confirmation mismatch: expected exact plan ID "${plan.planId}", got "${params.confirmPlanId}".`,
      operation: "plan-authorize",
    });
  }

  const requiresPermanentAck =
    plan.recoveryStrategy === "permanent-delete" ||
    plan.candidates.some((c) => c.recoveryStrategy === "permanent-delete");
  if (requiresPermanentAck && !params.permanentDeletionAcknowledged) {
    throw new OrbitError({
      code: "AUTHORIZATION_REQUIRED",
      message:
        "Plan uses irreversible permanent deletion; explicit permanent deletion acknowledgement is required.",
      operation: "plan-authorize",
    });
  }

  const check = await validateStoredPlanIntegrity(store, plan, params.liveProjects);
  if (!check.valid) {
    throw new OrbitError({
      code: "STALE_PLAN",
      message: check.staleReason ?? "Plan failed staleness validation.",
      operation: "plan-authorize",
    });
  }

  const auth: CleanupAuthorization = {
    authorizationId: `auth_${crypto.randomBytes(6).toString("hex")}`,
    planId: plan.planId,
    planDigest: plan.planDigest,
    authorizedAt: new Date().toISOString(),
    authorizedBy: params.authorizedBy,
    scopeProjectIds: [...plan.projectIds],
    permanentDeletionAcknowledged: Boolean(params.permanentDeletionAcknowledged),
    expiresAt: plan.expiresAt,
  };

  store.phase3.saveAuthorization(auth);
  store.phase3.updatePlanStatus(plan.planId, "AUTHORIZED");
  await store.flush();
  return auth;
}

export async function cancelStoredPlan(
  store: OrbitIndexStore,
  planId: string,
): Promise<CleanupPlanV3> {
  const existing = store.phase3.getCleanupPlan(planId);
  if (!existing) {
    throw new OrbitError({
      code: "PATH_NOT_FOUND",
      message: `Cleanup plan "${planId}" was not found.`,
      operation: "plan-cancel",
    });
  }
  if (existing.status === "COMPLETED" || existing.status === "EXECUTING") {
    throw new OrbitError({
      code: "INVALID_ARGUMENT",
      message: `Cannot cancel plan "${planId}" while status is "${existing.status}".`,
      operation: "plan-cancel",
    });
  }
  store.phase3.updatePlanStatus(planId, "CANCELLED");
  await store.flush();
  return store.phase3.getCleanupPlan(planId) ?? { ...existing, status: "CANCELLED" };
}
