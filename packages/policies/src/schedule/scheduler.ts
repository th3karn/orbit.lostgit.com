import type { OrbitIndexStore } from "@orbit/indexer";
import type { MaintenancePolicyConfig } from "@orbit/types";
import { getActiveMaintenancePolicy, saveMaintenancePolicy } from "../policy/manager.js";

export interface ScheduleStatusSummary {
  enabled: boolean;
  interval: MaintenancePolicyConfig["scheduleInterval"];
  mode: "read-only-recommendations-only";
  requiresRunningProcess: true;
  limitationNote: string;
}

export function getScheduleStatus(store: OrbitIndexStore): ScheduleStatusSummary {
  const policy = getActiveMaintenancePolicy(store);
  return {
    enabled: policy.scheduleEnabled,
    interval: policy.scheduleInterval,
    mode: "read-only-recommendations-only",
    requiresRunningProcess: true,
    limitationNote:
      "Optional scheduling is disabled by default, performs only read-only recommendation/expiry checks when enabled inside a running Orbit Desktop process, and does not install OS background daemons.",
  };
}

export function previewScheduledMaintenance(store: OrbitIndexStore): {
  status: ScheduleStatusSummary;
  actions: string[];
} {
  const status = getScheduleStatus(store);
  const policy = getActiveMaintenancePolicy(store);
  const actions: string[] = [
    `Evaluate inactivity > ${policy.inactivityMinDays} days (read-only insights).`,
    `Check quarantine items older than ${policy.quarantineRetentionDays} days for expiry notifications (no automatic purge).`,
    "Generate dry-run cache alerts without modifying files or deleting dependencies.",
  ];
  return { status, actions };
}

export async function disableSchedule(store: OrbitIndexStore): Promise<MaintenancePolicyConfig> {
  return saveMaintenancePolicy(store, {
    scheduleEnabled: false,
    scheduleInterval: "disabled",
  });
}
