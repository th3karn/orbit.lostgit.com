import { pathToFileURL } from "node:url";
import {
  DEFAULT_RESOURCE_PROFILES,
  evaluateRuntimeAdmission,
  resolveCloudDeploymentConfig,
  type ObservedWorkspaceState,
  type ReconciliationSeverity,
  type ResourceProfileId,
} from "@orbit/cloud-contracts";
import { LocalDockerRuntimeProvider } from "@orbit/runtime-provider";

export interface TenantQuotaSnapshot {
  readonly activeWorkspaces: number;
  readonly reservedVcpu: number;
  readonly reservedMemoryMiB: number;
  readonly allocatedStorageGiB: number;
  readonly limitWorkspaces: number;
  readonly limitVcpu: number;
  readonly limitMemoryMiB: number;
  readonly limitStorageGiB: number;
}

export function canReserveWorkspaceCapacity(params: {
  readonly profileId: ResourceProfileId;
  readonly quota: TenantQuotaSnapshot;
  readonly existingActiveReservationForGeneration: boolean;
}): { readonly allowed: boolean; readonly reason: string } {
  if (params.existingActiveReservationForGeneration) {
    return {
      allowed: false,
      reason: "An active reservation already exists for this workspace generation.",
    };
  }
  const profile = DEFAULT_RESOURCE_PROFILES.find((p) => p.id === params.profileId);
  if (!profile) {
    return { allowed: false, reason: `Unknown resource profile: ${params.profileId}` };
  }
  if (params.quota.activeWorkspaces + 1 > params.quota.limitWorkspaces) {
    return { allowed: false, reason: "Tenant concurrent workspace limit reached." };
  }
  if (params.quota.reservedVcpu + profile.vcpu > params.quota.limitVcpu) {
    return { allowed: false, reason: "Tenant CPU quota exceeded." };
  }
  if (params.quota.reservedMemoryMiB + profile.memoryMiB > params.quota.limitMemoryMiB) {
    return { allowed: false, reason: "Tenant memory quota exceeded." };
  }
  if (
    params.quota.allocatedStorageGiB + profile.persistentStorageGiB >
    params.quota.limitStorageGiB
  ) {
    return { allowed: false, reason: "Tenant persistent storage quota exceeded." };
  }
  return { allowed: true, reason: "Capacity available for reservation." };
}

export interface ReconciliationFinding {
  readonly severity: ReconciliationSeverity;
  readonly code: string;
  readonly message: string;
  readonly autoActionAllowed: boolean;
}

/**
 * Compares desired/DB workspace state against authoritative runtime state.
 * NEVER auto-deletes unidentified resources or user data on ambiguous states.
 */
export function classifyReconciliationDrift(params: {
  readonly orbitOwned: boolean;
  readonly dbState: ObservedWorkspaceState;
  readonly runtimeState: ObservedWorkspaceState | "MISSING" | "UNREACHABLE";
}): ReconciliationFinding {
  if (!params.orbitOwned) {
    return {
      severity: "INFORMATIONAL",
      code: "UNOWNED_RESOURCE_IGNORED",
      message: "Resource is not owned by Orbit and must never be modified or removed.",
      autoActionAllowed: false,
    };
  }
  if (params.runtimeState === "UNREACHABLE") {
    return {
      severity: "WARNING",
      code: "RUNTIME_UNREACHABLE",
      message:
        "Runtime node is temporarily unreachable; do NOT release active reservations or mark deleted.",
      autoActionAllowed: false,
    };
  }
  if (params.dbState === "RUNNING" && params.runtimeState === "MISSING") {
    return {
      severity: "CRITICAL",
      code: "MISSING_RUNNING_INSTANCE",
      message:
        "Workspace marked RUNNING in database but absent on runtime node; recovery required.",
      autoActionAllowed: false,
    };
  }
  if (params.dbState === "STOPPED" && params.runtimeState === "RUNNING") {
    return {
      severity: "RECOVERABLE",
      code: "ORPHANED_RUNNING_INSTANCE",
      message: "Orbit-owned instance still running while desired/DB state is STOPPED.",
      autoActionAllowed: true,
    };
  }
  if (params.dbState !== params.runtimeState) {
    return {
      severity: "MANUAL_REVIEW_REQUIRED",
      code: "STATE_MISMATCH",
      message: `Database state (${params.dbState}) differs from runtime state (${params.runtimeState}).`,
      autoActionAllowed: false,
    };
  }
  return {
    severity: "INFORMATIONAL",
    code: "IN_SYNC",
    message: "Desired and observed workspace states match.",
    autoActionAllowed: false,
  };
}

export async function runOrchestratorPreflight(): Promise<void> {
  const cfg = resolveCloudDeploymentConfig(process.env);
  const provider = new LocalDockerRuntimeProvider();
  const caps = await provider.capabilities();
  const admission = evaluateRuntimeAdmission({
    mode: cfg.mode,
    capabilities: caps,
    templateId: "NODE_JS",
  });

  process.stdout.write(
    `Orbit Workspace Orchestrator Preflight\n` +
      `  Deployment Mode : ${cfg.mode}\n` +
      `  Runtime Provider: ${provider.id} (available=${caps.available}, isolation=${caps.isolationModel})\n` +
      `  Object Storage  : ${cfg.objectStorageConfigured ? "CONFIGURED" : "NOT_CONFIGURED"}\n` +
      `  Preview Origin  : ${cfg.previewBaseDomainConfigured ? "CONFIGURED" : "NOT_CONFIGURED"}\n` +
      `  Admission       : ${admission.allowed ? "ALLOWED" : "DENIED"}\n`,
  );
  for (const blocker of admission.blockers) {
    process.stdout.write(`  Blocker         : ${blocker}\n`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  void runOrchestratorPreflight();
}
