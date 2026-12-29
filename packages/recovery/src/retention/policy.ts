import type { OrbitIndexStore } from "@orbit/indexer";
import type { QuarantineEntryRecord } from "@orbit/types";

export interface QuarantineExpiryNotice {
  quarantineId: string;
  projectName: string;
  expiredAt: string;
  logicalBytes: string;
  actionRequired: string;
}

/**
 * Computes informational retention notifications only; never purges quarantine automatically.
 */
export function evaluateQuarantineRetentionReminders(
  store: OrbitIndexStore,
  now = new Date(),
): QuarantineExpiryNotice[] {
  const entries = store.phase3.listQuarantineEntries();
  const notices: QuarantineExpiryNotice[] = [];

  for (const entry of entries) {
    if (entry.status !== "QUARANTINED") continue;
    const expMs = Date.parse(entry.expiresAt);
    if (Number.isFinite(expMs) && expMs <= now.getTime()) {
      notices.push({
        quarantineId: entry.quarantineId,
        projectName: entry.projectName,
        expiredAt: entry.expiresAt,
        logicalBytes: entry.logicalBytes,
        actionRequired: `Retention window elapsed; explicitly inspect or purge via \`orbit recovery purge ${entry.quarantineId}\`.`,
      });
    }
  }

  return notices;
}

export function summarizeQuarantineTotals(entries: readonly QuarantineEntryRecord[]): {
  activeEntriesCount: number;
  quarantinedBytes: string;
} {
  let sum = 0n;
  let active = 0;
  for (const e of entries) {
    if (e.status === "QUARANTINED") {
      active += 1;
      sum += BigInt(e.logicalBytes);
    }
  }
  return {
    activeEntriesCount: active,
    quarantinedBytes: sum.toString(10),
  };
}
