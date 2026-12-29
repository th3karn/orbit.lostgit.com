import { DEFAULT_MAINTENANCE_POLICY } from "@orbit/config";
import type { OrbitIndexStore } from "@orbit/indexer";
import {
  MaintenancePolicyConfigSchema,
  OrbitError,
  type MaintenancePolicyConfig,
} from "@orbit/types";

export function getActiveMaintenancePolicy(
  store: OrbitIndexStore,
  policyId = "default",
): MaintenancePolicyConfig {
  const existing = store.phase3.getPolicy(policyId);
  if (existing) {
    const parsed = MaintenancePolicyConfigSchema.safeParse(existing);
    if (parsed.success) return parsed.data;
  }
  return { ...DEFAULT_MAINTENANCE_POLICY, policyId };
}

export async function saveMaintenancePolicy(
  store: OrbitIndexStore,
  input: Partial<MaintenancePolicyConfig> & { policyId?: string },
): Promise<MaintenancePolicyConfig> {
  const base = getActiveMaintenancePolicy(store, input.policyId ?? "default");
  const candidate: MaintenancePolicyConfig = {
    ...base,
    ...input,
    updatedAt: new Date().toISOString(),
  };

  const validated = MaintenancePolicyConfigSchema.safeParse(candidate);
  if (!validated.success) {
    throw new OrbitError({
      code: "INVALID_CONFIGURATION",
      message: `Invalid maintenance policy: ${validated.error.issues[0]?.message ?? "validation failed"}`,
      operation: "policy-save",
    });
  }

  store.phase3.upsertPolicy(validated.data);
  await store.flush();
  return validated.data;
}

export function listMaintenancePolicies(store: OrbitIndexStore): MaintenancePolicyConfig[] {
  const rows = store.phase3.listPolicies();
  if (rows.length === 0) {
    return [{ ...DEFAULT_MAINTENANCE_POLICY }];
  }
  return rows;
}
