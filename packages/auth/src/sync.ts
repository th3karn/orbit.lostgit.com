export interface SyncedPreferencesSnapshot {
  readonly theme: "dark" | "light" | "system";
  readonly byteUnit: "iec" | "si";
  readonly compactDensity: boolean;
  readonly revision: number;
  readonly updatedAt: string;
}

export interface SyncMergeResult {
  readonly status: "APPLIED" | "CONFLICT" | "SKIPPED_DISABLED";
  readonly resolved: SyncedPreferencesSnapshot;
  readonly conflictFields: readonly string[];
}

export function mergePreferenceSync(params: {
  readonly syncEnabled: boolean;
  readonly local: SyncedPreferencesSnapshot;
  readonly remote: SyncedPreferencesSnapshot;
  readonly expectedRemoteRevision: number;
}): SyncMergeResult {
  const { syncEnabled, local, remote, expectedRemoteRevision } = params;
  if (!syncEnabled) {
    return {
      status: "SKIPPED_DISABLED",
      resolved: local,
      conflictFields: [],
    };
  }

  const conflictFields: string[] = [];
  if (remote.revision !== expectedRemoteRevision) {
    if (local.theme !== remote.theme) conflictFields.push("theme");
    if (local.byteUnit !== remote.byteUnit) conflictFields.push("byteUnit");
    if (local.compactDensity !== remote.compactDensity) conflictFields.push("compactDensity");

    if (conflictFields.length > 0) {
      return {
        status: "CONFLICT",
        resolved: remote,
        conflictFields,
      };
    }
  }

  return {
    status: "APPLIED",
    resolved: {
      theme: local.theme,
      byteUnit: local.byteUnit,
      compactDensity: local.compactDensity,
      revision: Math.max(remote.revision, expectedRemoteRevision) + 1,
      updatedAt: new Date().toISOString(),
    },
    conflictFields: [],
  };
}
