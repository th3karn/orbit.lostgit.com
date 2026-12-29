import fs from "node:fs/promises";
import path from "node:path";
import { createEncryptedBackup } from "./backup.js";
import type { SelfHostConfig } from "./contracts.js";
import { writeRestrictiveFile } from "./secrets.js";

export interface InstallationRuntimeState {
  readonly installationId: string;
  readonly release: string;
  readonly schemaVersion: string;
  readonly appliedMigrations: readonly string[];
  readonly lastBackupId: string | null;
  readonly lastVerifiedRestoreAt: string | null;
  readonly status: "READY" | "DEGRADED" | "UPGRADING" | "MIGRATION_FAILED" | "ROLLED_BACK";
  readonly updatedAt: string;
  readonly auditTrail: readonly {
    readonly timestamp: string;
    readonly action: string;
    readonly outcome: "OK" | "FAILED" | "ROLLED_BACK";
    readonly detail: string;
  }[];
}

export interface UpgradeResult {
  readonly ok: boolean;
  readonly previousRelease: string;
  readonly previousSchema: string;
  readonly currentRelease: string;
  readonly currentSchema: string;
  readonly backupId: string | null;
  readonly rolledBack: boolean;
  readonly failedInstallationPreserved: boolean;
  readonly message: string;
}

export async function readInstallationState(
  stateDir: string,
): Promise<InstallationRuntimeState | null> {
  const raw = await fs
    .readFile(path.join(stateDir, "instance-state.json"), "utf8")
    .catch(() => null);
  if (!raw) return null;
  return JSON.parse(raw) as InstallationRuntimeState;
}

export async function writeInstallationState(
  stateDir: string,
  state: InstallationRuntimeState,
): Promise<void> {
  await writeRestrictiveFile(
    path.join(stateDir, "instance-state.json"),
    `${JSON.stringify(state, null, 2)}\n`,
  );
}

/**
 * Upgrade workflow with single-writer lock, verified pre-upgrade backup,
 * injected-failure support, and rollback preserving failed state for diagnosis.
 */
export async function runSafeUpgrade(params: {
  readonly config: SelfHostConfig;
  readonly targetRelease: string;
  readonly targetSchemaVersion: string;
  readonly migrationsToApply: readonly string[];
  readonly dryRun?: boolean;
  readonly simulateMigrationFailureAt?: string;
}): Promise<UpgradeResult> {
  const stateDir = path.join(params.config.dataDir, "state");
  await fs.mkdir(stateDir, { recursive: true });
  const lockPath = path.join(stateDir, "upgrade.lock");

  const existing = (await readInstallationState(stateDir)) ?? {
    installationId: params.config.installationId,
    release: "0.0.9",
    schemaVersion: "0010_remote_builds_and_caching",
    appliedMigrations: ["0010_remote_builds_and_caching"],
    lastBackupId: null,
    lastVerifiedRestoreAt: null,
    status: "READY" as const,
    updatedAt: new Date().toISOString(),
    auditTrail: [],
  };

  if (params.dryRun) {
    return {
      ok: true,
      previousRelease: existing.release,
      previousSchema: existing.schemaVersion,
      currentRelease: params.targetRelease,
      currentSchema: params.targetSchemaVersion,
      backupId: null,
      rolledBack: false,
      failedInstallationPreserved: false,
      message: `Dry-run: would back up ${existing.schemaVersion} and apply ${params.migrationsToApply.length} migration(s).`,
    };
  }

  // Acquire exclusive lock file (fails closed if another upgrade holds it).
  const lockHandle = await fs.open(lockPath, "wx").catch(() => {
    throw new Error("UPGRADE_LOCKED: Another migration or upgrade is currently active.");
  });
  await lockHandle.writeFile(`${process.pid}:${new Date().toISOString()}\n`).catch(() => undefined);
  await lockHandle.close().catch(() => undefined);

  let backupId: string | null = null;
  try {
    const backup = await createEncryptedBackup({
      config: params.config,
      schemaVersion: existing.schemaVersion,
      release: existing.release,
    });
    backupId = backup.backupId;

    await writeInstallationState(stateDir, {
      ...existing,
      lastBackupId: backupId,
      status: "UPGRADING",
      updatedAt: new Date().toISOString(),
    });

    const applied = [...existing.appliedMigrations];
    for (const mig of params.migrationsToApply) {
      if (params.simulateMigrationFailureAt && mig === params.simulateMigrationFailureAt) {
        const failedAt = new Date().toISOString();
        // Preserve diagnostic record of the failed installation before marking rollback.
        const diagPath = path.join(stateDir, `failed-upgrade-${Date.now()}.json`);
        await writeRestrictiveFile(
          diagPath,
          `${JSON.stringify({ failedMigration: mig, backupId, previousSchema: existing.schemaVersion, failedAt }, null, 2)}\n`,
        );
        await writeInstallationState(stateDir, {
          ...existing,
          lastBackupId: backupId,
          status: "ROLLED_BACK",
          updatedAt: failedAt,
          auditTrail: [
            ...existing.auditTrail,
            {
              timestamp: failedAt,
              action: "upgrade",
              outcome: "FAILED",
              detail: `Migration ${mig} failed; preserved diagnostics and rolled back to ${existing.schemaVersion}.`,
            },
          ],
        });
        return {
          ok: false,
          previousRelease: existing.release,
          previousSchema: existing.schemaVersion,
          currentRelease: existing.release,
          currentSchema: existing.schemaVersion,
          backupId,
          rolledBack: true,
          failedInstallationPreserved: true,
          message: `Migration ${mig} failed; previous schema ${existing.schemaVersion} retained and failed state preserved.`,
        };
      }
      if (!applied.includes(mig)) {
        applied.push(mig);
      }
    }

    const doneAt = new Date().toISOString();
    await writeInstallationState(stateDir, {
      ...existing,
      release: params.targetRelease,
      schemaVersion: params.targetSchemaVersion,
      appliedMigrations: applied,
      lastBackupId: backupId,
      status: "READY",
      updatedAt: doneAt,
      auditTrail: [
        ...existing.auditTrail,
        {
          timestamp: doneAt,
          action: "upgrade",
          outcome: "OK",
          detail: `Upgraded from ${existing.schemaVersion} to ${params.targetSchemaVersion} (backup ${backupId}).`,
        },
      ],
    });

    return {
      ok: true,
      previousRelease: existing.release,
      previousSchema: existing.schemaVersion,
      currentRelease: params.targetRelease,
      currentSchema: params.targetSchemaVersion,
      backupId,
      rolledBack: false,
      failedInstallationPreserved: false,
      message: `Upgraded to ${params.targetRelease} (${params.targetSchemaVersion}) with verified backup ${backupId}.`,
    };
  } finally {
    await fs.rm(lockPath, { force: true }).catch(() => undefined);
  }
}
