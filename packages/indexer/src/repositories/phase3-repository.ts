import type {
  CleanupAuthorization,
  CleanupPlanV3,
  HibernationManifestRecord,
  MaintenancePolicyConfig,
  OperationJournalRecord,
  OperationJournalStatus,
  OperationLockRecord,
  PlanStatus,
  ProjectLifecycleRecord,
  ProjectProtectionRecord,
  QuarantineEntryRecord,
  RestorationVerificationLevel,
  StorageRecoveryMeasurement,
} from "@orbit/types";
import { OrbitError } from "@orbit/types";
import type { SqlDatabaseHandle } from "../database/driver.js";

/**
 * Low-level persistent SQLite repository for Phase 03 lifecycle state, protections, plans,
 * operation journals, locks, hibernation manifests, quarantine entries, policies, and recovery
 * measurements. Every method leaves discovered user files untouched.
 */
export class Phase3Repository {
  private readonly db: SqlDatabaseHandle;

  constructor(db: SqlDatabaseHandle) {
    this.db = db;
  }

  async flush(): Promise<void> {
    await this.db.flush();
  }

  // ---------- Project Lifecycle ----------

  getProjectLifecycle(projectId: string): ProjectLifecycleRecord | null {
    const row = this.db
      .prepare("SELECT * FROM project_lifecycle WHERE project_id = ?;")
      .get<Record<string, unknown>>(projectId);
    return row ? this.mapLifecycleRow(row) : null;
  }

  getProjectLifecycleByPath(canonicalPath: string): ProjectLifecycleRecord | null {
    const row = this.db
      .prepare("SELECT * FROM project_lifecycle WHERE canonical_path = ?;")
      .get<Record<string, unknown>>(canonicalPath);
    return row ? this.mapLifecycleRow(row) : null;
  }

  listProjectLifecycles(): ProjectLifecycleRecord[] {
    return this.db
      .prepare("SELECT * FROM project_lifecycle ORDER BY updated_at DESC;")
      .all<Record<string, unknown>>()
      .map((r) => this.mapLifecycleRow(r));
  }

  upsertProjectLifecycle(record: ProjectLifecycleRecord): void {
    this.db
      .prepare(
        `INSERT INTO project_lifecycle (
          project_id, canonical_path, state, last_operation_id, last_transition_reason,
          evidence_json, updated_at, last_restored_at, last_hibernated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(project_id) DO UPDATE SET
          canonical_path = excluded.canonical_path,
          state = excluded.state,
          last_operation_id = excluded.last_operation_id,
          last_transition_reason = excluded.last_transition_reason,
          evidence_json = excluded.evidence_json,
          updated_at = excluded.updated_at,
          last_restored_at = COALESCE(excluded.last_restored_at, project_lifecycle.last_restored_at),
          last_hibernated_at = COALESCE(excluded.last_hibernated_at, project_lifecycle.last_hibernated_at);`,
      )
      .run(
        record.projectId,
        record.canonicalPath,
        record.state,
        record.lastOperationId,
        record.lastTransitionReason,
        record.evidenceJson,
        record.updatedAt,
        record.lastRestoredAt,
        record.lastHibernatedAt,
      );
  }

  private mapLifecycleRow(row: Record<string, unknown>): ProjectLifecycleRecord {
    return {
      projectId: String(row["project_id"]),
      canonicalPath: String(row["canonical_path"]),
      state: String(row["state"]) as ProjectLifecycleRecord["state"],
      lastOperationId: row["last_operation_id"] !== null ? String(row["last_operation_id"]) : null,
      lastTransitionReason: String(row["last_transition_reason"]),
      evidenceJson: String(row["evidence_json"] ?? "[]"),
      updatedAt: String(row["updated_at"]),
      lastRestoredAt: row["last_restored_at"] !== null ? String(row["last_restored_at"]) : null,
      lastHibernatedAt:
        row["last_hibernated_at"] !== null ? String(row["last_hibernated_at"]) : null,
    };
  }

  // ---------- Project Protections ----------

  upsertProtection(rule: ProjectProtectionRecord): void {
    this.db
      .prepare(
        `INSERT INTO project_protections (
          protection_id, project_id, target_path, canonical_path, scope, relative_target,
          reason, created_at, created_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(canonical_path, scope) DO UPDATE SET
          project_id = excluded.project_id,
          target_path = excluded.target_path,
          relative_target = excluded.relative_target,
          reason = excluded.reason,
          created_by = excluded.created_by;`,
      )
      .run(
        rule.protectionId,
        rule.projectId,
        rule.targetPath,
        rule.canonicalPath,
        rule.scope,
        rule.relativeTarget,
        rule.reason,
        rule.createdAt,
        rule.createdBy,
      );
  }

  removeProtectionByPath(canonicalPath: string): number {
    const existing = this.db
      .prepare("SELECT COUNT(*) AS cnt FROM project_protections WHERE canonical_path = ?;")
      .get<{ cnt: number }>(canonicalPath);
    const count = Number(existing?.cnt ?? 0);
    this.db.prepare("DELETE FROM project_protections WHERE canonical_path = ?;").run(canonicalPath);
    return count;
  }

  listProtections(): ProjectProtectionRecord[] {
    return this.db
      .prepare("SELECT * FROM project_protections ORDER BY created_at DESC;")
      .all<Record<string, unknown>>()
      .map((row) => ({
        protectionId: String(row["protection_id"]),
        projectId: row["project_id"] !== null ? String(row["project_id"]) : null,
        targetPath: String(row["target_path"]),
        canonicalPath: String(row["canonical_path"]),
        scope: String(row["scope"]) as ProjectProtectionRecord["scope"],
        relativeTarget: row["relative_target"] !== null ? String(row["relative_target"]) : null,
        reason: String(row["reason"]),
        createdAt: String(row["created_at"]),
        createdBy: String(row["created_by"]),
      }));
  }

  // ---------- Cleanup Plans & Authorizations ----------

  saveCleanupPlan(plan: CleanupPlanV3): void {
    this.db.exec("BEGIN TRANSACTION;");
    try {
      this.db
        .prepare(
          `INSERT INTO cleanup_plans (
            plan_id, schema_version, plan_digest, created_at, expires_at, operation_type,
            hibernation_mode, recovery_strategy, status, policy_fingerprint, dry_run_only, plan_json
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(plan_id) DO UPDATE SET
            status = excluded.status,
            dry_run_only = excluded.dry_run_only,
            plan_json = excluded.plan_json;`,
        )
        .run(
          plan.planId,
          plan.schemaVersion,
          plan.planDigest,
          plan.createdAt,
          plan.expiresAt,
          plan.operationType,
          plan.hibernationMode,
          plan.recoveryStrategy,
          plan.status,
          plan.policyFingerprint,
          plan.dryRunOnly ? 1 : 0,
          JSON.stringify(plan),
        );

      this.db.prepare("DELETE FROM cleanup_candidates WHERE plan_id = ?;").run(plan.planId);
      const insertCand = this.db.prepare(
        `INSERT INTO cleanup_candidates (
          plan_id, candidate_id, project_id, relative_path, target_path,
          candidate_identity, category, risk, eligible, logical_bytes, blocked_reason
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
      );
      for (const cand of [...plan.candidates, ...plan.excludedCandidates]) {
        insertCand.run(
          plan.planId,
          cand.candidateId,
          cand.projectId,
          cand.relativePath,
          cand.targetPath,
          cand.candidateIdentity,
          cand.category,
          cand.risk,
          cand.eligible ? 1 : 0,
          cand.logicalBytes,
          cand.blockedReason,
        );
      }
      this.db.exec("COMMIT;");
    } catch (error) {
      this.db.exec("ROLLBACK;");
      throw error;
    }
  }

  getCleanupPlan(planId: string): CleanupPlanV3 | null {
    const row = this.db
      .prepare("SELECT plan_json, status, dry_run_only FROM cleanup_plans WHERE plan_id = ?;")
      .get<{ plan_json: string; status: string; dry_run_only: number }>(planId);
    if (!row) return null;
    const plan = JSON.parse(row.plan_json) as CleanupPlanV3;
    plan.status = row.status as PlanStatus;
    plan.dryRunOnly = row.dry_run_only === 1;
    return plan;
  }

  listCleanupPlans(limit = 50): CleanupPlanV3[] {
    const rows = this.db
      .prepare(
        "SELECT plan_json, status, dry_run_only FROM cleanup_plans ORDER BY created_at DESC LIMIT ?;",
      )
      .all<{ plan_json: string; status: string; dry_run_only: number }>(
        Math.max(1, Math.min(200, limit)),
      );
    return rows.map((row) => {
      const plan = JSON.parse(row.plan_json) as CleanupPlanV3;
      plan.status = row.status as PlanStatus;
      plan.dryRunOnly = row.dry_run_only === 1;
      return plan;
    });
  }

  updatePlanStatus(planId: string, status: PlanStatus): void {
    const existing = this.getCleanupPlan(planId);
    if (!existing) return;
    existing.status = status;
    this.db
      .prepare("UPDATE cleanup_plans SET status = ?, plan_json = ? WHERE plan_id = ?;")
      .run(status, JSON.stringify(existing), planId);
  }

  saveAuthorization(auth: CleanupAuthorization): void {
    this.db
      .prepare(
        `INSERT INTO cleanup_authorizations (
          authorization_id, plan_id, plan_digest, authorized_at, authorized_by,
          scope_projects_json, permanent_acknowledged, expires_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?);`,
      )
      .run(
        auth.authorizationId,
        auth.planId,
        auth.planDigest,
        auth.authorizedAt,
        auth.authorizedBy,
        JSON.stringify(auth.scopeProjectIds),
        auth.permanentDeletionAcknowledged ? 1 : 0,
        auth.expiresAt,
      );
  }

  getLatestAuthorizationForPlan(planId: string): CleanupAuthorization | null {
    const row = this.db
      .prepare(
        `SELECT * FROM cleanup_authorizations WHERE plan_id = ? ORDER BY authorized_at DESC LIMIT 1;`,
      )
      .get<Record<string, unknown>>(planId);
    if (!row) return null;
    return {
      authorizationId: String(row["authorization_id"]),
      planId: String(row["plan_id"]),
      planDigest: String(row["plan_digest"]),
      authorizedAt: String(row["authorized_at"]),
      authorizedBy: String(row["authorized_by"]) as CleanupAuthorization["authorizedBy"],
      scopeProjectIds: JSON.parse(String(row["scope_projects_json"] ?? "[]")) as string[],
      permanentDeletionAcknowledged: Number(row["permanent_acknowledged"]) === 1,
      expiresAt: String(row["expires_at"]),
    };
  }

  // ---------- Operation Journal & Events ----------

  insertOperationJournal(entry: OperationJournalRecord): void {
    this.db
      .prepare(
        `INSERT INTO operation_journals (
          operation_id, plan_id, authorization_id, project_id, operation_type, status,
          source_path, source_identity, relative_path, destination_path, recovery_strategy,
          precondition_json, verification_json, recovery_available, failure_message,
          started_at, completed_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
      )
      .run(
        entry.operationId,
        entry.planId,
        entry.authorizationId,
        entry.projectId,
        entry.operationType,
        entry.status,
        entry.sourcePath,
        entry.sourceIdentity,
        entry.relativePath,
        entry.destinationPath,
        entry.recoveryStrategy,
        entry.preconditionJson,
        entry.verificationJson,
        entry.recoveryAvailable ? 1 : 0,
        entry.failureMessage,
        entry.startedAt,
        entry.completedAt,
      );
  }

  updateOperationJournalStatus(params: {
    operationId: string;
    status: OperationJournalStatus;
    destinationPath?: string | null | undefined;
    verificationJson?: string | null | undefined;
    recoveryAvailable?: boolean | undefined;
    failureMessage?: string | null | undefined;
    completedAt?: string | null | undefined;
  }): void {
    const cur = this.getOperationJournal(params.operationId);
    if (!cur) return;
    this.db
      .prepare(
        `UPDATE operation_journals SET
          status = ?,
          destination_path = ?,
          verification_json = ?,
          recovery_available = ?,
          failure_message = ?,
          completed_at = ?
        WHERE operation_id = ?;`,
      )
      .run(
        params.status,
        params.destinationPath !== undefined ? params.destinationPath : cur.destinationPath,
        params.verificationJson !== undefined ? params.verificationJson : cur.verificationJson,
        params.recoveryAvailable !== undefined
          ? params.recoveryAvailable
            ? 1
            : 0
          : cur.recoveryAvailable
            ? 1
            : 0,
        params.failureMessage !== undefined ? params.failureMessage : cur.failureMessage,
        params.completedAt !== undefined ? params.completedAt : cur.completedAt,
        params.operationId,
      );
  }

  appendOperationStep(
    operationId: string,
    stepName: string,
    status: string,
    detail?: string,
  ): void {
    this.db
      .prepare(
        `INSERT INTO operation_steps (operation_id, step_name, status, detail, recorded_at)
         VALUES (?, ?, ?, ?, ?);`,
      )
      .run(operationId, stepName, status, detail ?? null, new Date().toISOString());
  }

  appendOperationEvent(operationId: string | null, eventType: string, message: string): void {
    this.db
      .prepare(
        `INSERT INTO operation_events (operation_id, event_type, message, recorded_at)
         VALUES (?, ?, ?, ?);`,
      )
      .run(operationId, eventType, message, new Date().toISOString());
  }

  getOperationJournal(operationId: string): OperationJournalRecord | null {
    const row = this.db
      .prepare("SELECT * FROM operation_journals WHERE operation_id = ?;")
      .get<Record<string, unknown>>(operationId);
    return row ? this.mapJournalRow(row) : null;
  }

  listOperationJournals(limit = 50): OperationJournalRecord[] {
    return this.db
      .prepare("SELECT * FROM operation_journals ORDER BY started_at DESC LIMIT ?;")
      .all<Record<string, unknown>>(Math.max(1, Math.min(200, limit)))
      .map((r) => this.mapJournalRow(r));
  }

  listIncompleteOperationJournals(): OperationJournalRecord[] {
    return this.db
      .prepare(
        `SELECT * FROM operation_journals
         WHERE status IN ('PREPARING', 'PREPARED', 'EXECUTING', 'MOVED', 'VERIFYING', 'PURGING', 'ROLLING_BACK', 'INTERRUPTED', 'RECOVERY_REQUIRED')
         ORDER BY started_at ASC;`,
      )
      .all<Record<string, unknown>>()
      .map((r) => this.mapJournalRow(r));
  }

  private mapJournalRow(row: Record<string, unknown>): OperationJournalRecord {
    return {
      operationId: String(row["operation_id"]),
      planId: row["plan_id"] !== null ? String(row["plan_id"]) : null,
      authorizationId: row["authorization_id"] !== null ? String(row["authorization_id"]) : null,
      projectId: row["project_id"] !== null ? String(row["project_id"]) : null,
      operationType: String(row["operation_type"]) as OperationJournalRecord["operationType"],
      status: String(row["status"]) as OperationJournalStatus,
      sourcePath: String(row["source_path"]),
      sourceIdentity: row["source_identity"] !== null ? String(row["source_identity"]) : null,
      relativePath: row["relative_path"] !== null ? String(row["relative_path"]) : null,
      destinationPath: row["destination_path"] !== null ? String(row["destination_path"]) : null,
      recoveryStrategy: String(
        row["recovery_strategy"],
      ) as OperationJournalRecord["recoveryStrategy"],
      preconditionJson: String(row["precondition_json"] ?? "{}"),
      verificationJson: row["verification_json"] !== null ? String(row["verification_json"]) : null,
      recoveryAvailable: Number(row["recovery_available"]) === 1,
      failureMessage: row["failure_message"] !== null ? String(row["failure_message"]) : null,
      startedAt: String(row["started_at"]),
      completedAt: row["completed_at"] !== null ? String(row["completed_at"]) : null,
    };
  }

  // ---------- Cross-Process Operation Locks ----------

  tryAcquireLocks(params: {
    lockKeys: readonly string[];
    operationId: string;
    ownerPid: number;
    hostname: string;
    scope: string;
    isPidAlive?: (pid: number) => boolean;
  }): { acquired: boolean; conflicts: OperationLockRecord[] } {
    const sortedKeys = Array.from(new Set(params.lockKeys)).sort();
    const now = new Date().toISOString();
    const checkAlive =
      params.isPidAlive ??
      ((pid: number) => {
        if (pid <= 0) return false;
        try {
          process.kill(pid, 0);
          return true;
        } catch (err) {
          return (err as NodeJS.ErrnoException).code === "EPERM";
        }
      });

    this.db.exec("BEGIN TRANSACTION;");
    try {
      const conflicts: OperationLockRecord[] = [];
      for (const lockKey of sortedKeys) {
        const existing = this.db
          .prepare("SELECT * FROM operation_locks WHERE lock_key = ?;")
          .get<Record<string, unknown>>(lockKey);
        if (existing) {
          const existingPid = Number(existing["owner_pid"]);
          const sameHost = String(existing["hostname"]) === params.hostname;
          const alive = !sameHost || checkAlive(existingPid);
          if (alive) {
            conflicts.push({
              lockKey: String(existing["lock_key"]),
              operationId: String(existing["operation_id"]),
              ownerPid: existingPid,
              hostname: String(existing["hostname"]),
              acquiredAt: String(existing["acquired_at"]),
              scope: String(existing["scope"]),
            });
          } else {
            // Reclaim stale lock belonging to confirmed dead local PID
            this.db.prepare("DELETE FROM operation_locks WHERE lock_key = ?;").run(lockKey);
          }
        }
      }

      if (conflicts.length > 0) {
        this.db.exec("ROLLBACK;");
        return { acquired: false, conflicts };
      }

      const insert = this.db.prepare(
        `INSERT INTO operation_locks (lock_key, operation_id, owner_pid, hostname, acquired_at, scope)
         VALUES (?, ?, ?, ?, ?, ?);`,
      );
      for (const lockKey of sortedKeys) {
        insert.run(
          lockKey,
          params.operationId,
          params.ownerPid,
          params.hostname,
          now,
          params.scope,
        );
      }
      this.db.exec("COMMIT;");
      return { acquired: true, conflicts: [] };
    } catch (error) {
      this.db.exec("ROLLBACK;");
      throw error;
    }
  }

  releaseLocksByOperation(operationId: string): void {
    this.db.prepare("DELETE FROM operation_locks WHERE operation_id = ?;").run(operationId);
  }

  listOperationLocks(): OperationLockRecord[] {
    return this.db
      .prepare("SELECT * FROM operation_locks ORDER BY acquired_at ASC;")
      .all<Record<string, unknown>>()
      .map((row) => ({
        lockKey: String(row["lock_key"]),
        operationId: String(row["operation_id"]),
        ownerPid: Number(row["owner_pid"]),
        hostname: String(row["hostname"]),
        acquiredAt: String(row["acquired_at"]),
        scope: String(row["scope"]),
      }));
  }

  // ---------- Quarantine & Hibernation Manifests ----------

  upsertQuarantineEntry(entry: QuarantineEntryRecord): void {
    this.db
      .prepare(
        `INSERT INTO quarantine_entries (
          quarantine_id, operation_id, plan_id, project_id, project_name, original_root_path,
          original_relative_path, original_target_path, original_identity, original_volume_id,
          quarantine_path, quarantine_identity, quarantine_volume_id, logical_bytes,
          allocated_bytes, status, created_at, retention_days, expires_at, verified_ownership,
          restored_at, purged_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(quarantine_id) DO UPDATE SET
          quarantine_identity = excluded.quarantine_identity,
          status = excluded.status,
          retention_days = excluded.retention_days,
          expires_at = excluded.expires_at,
          restored_at = excluded.restored_at,
          purged_at = excluded.purged_at;`,
      )
      .run(
        entry.quarantineId,
        entry.operationId,
        entry.planId,
        entry.projectId,
        entry.projectName,
        entry.originalRootPath,
        entry.originalRelativePath,
        entry.originalTargetPath,
        entry.originalIdentity,
        entry.originalVolumeId,
        entry.quarantinePath,
        entry.quarantineIdentity,
        entry.quarantineVolumeId,
        entry.logicalBytes,
        entry.allocatedBytes,
        entry.status,
        entry.createdAt,
        entry.retentionDays,
        entry.expiresAt,
        entry.verifiedOwnership ? 1 : 0,
        entry.restoredAt,
        entry.purgedAt,
      );
  }

  getQuarantineEntry(idOrOperationId: string): QuarantineEntryRecord | null {
    const row = this.db
      .prepare(
        `SELECT * FROM quarantine_entries WHERE quarantine_id = ? OR operation_id = ? LIMIT 1;`,
      )
      .get<Record<string, unknown>>(idOrOperationId, idOrOperationId);
    return row ? this.mapQuarantineRow(row) : null;
  }

  listQuarantineEntries(projectId?: string): QuarantineEntryRecord[] {
    const rows = projectId
      ? this.db
          .prepare(
            "SELECT * FROM quarantine_entries WHERE project_id = ? ORDER BY created_at DESC;",
          )
          .all<Record<string, unknown>>(projectId)
      : this.db
          .prepare("SELECT * FROM quarantine_entries ORDER BY created_at DESC;")
          .all<Record<string, unknown>>();
    return rows.map((r) => this.mapQuarantineRow(r));
  }

  private mapQuarantineRow(row: Record<string, unknown>): QuarantineEntryRecord {
    return {
      quarantineId: String(row["quarantine_id"]),
      operationId: String(row["operation_id"]),
      planId: String(row["plan_id"]),
      projectId: String(row["project_id"]),
      projectName: String(row["project_name"]),
      originalRootPath: String(row["original_root_path"]),
      originalRelativePath: String(row["original_relative_path"]),
      originalTargetPath: String(row["original_target_path"]),
      originalIdentity: row["original_identity"] !== null ? String(row["original_identity"]) : null,
      originalVolumeId:
        row["original_volume_id"] !== null ? String(row["original_volume_id"]) : null,
      quarantinePath: String(row["quarantine_path"]),
      quarantineIdentity:
        row["quarantine_identity"] !== null ? String(row["quarantine_identity"]) : null,
      quarantineVolumeId:
        row["quarantine_volume_id"] !== null ? String(row["quarantine_volume_id"]) : null,
      logicalBytes: String(row["logical_bytes"]),
      allocatedBytes: row["allocated_bytes"] !== null ? String(row["allocated_bytes"]) : null,
      status: String(row["status"]) as QuarantineEntryRecord["status"],
      createdAt: String(row["created_at"]),
      retentionDays: Number(row["retention_days"]),
      expiresAt: String(row["expires_at"]),
      verifiedOwnership: Number(row["verified_ownership"]) === 1,
      restoredAt: row["restored_at"] !== null ? String(row["restored_at"]) : null,
      purgedAt: row["purged_at"] !== null ? String(row["purged_at"]) : null,
    };
  }

  saveHibernationManifest(manifest: HibernationManifestRecord): void {
    this.db
      .prepare(
        `INSERT INTO hibernation_manifests (
          manifest_id, schema_version, operation_id, project_id, original_project_path,
          package_manager, readiness, manifest_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(manifest_id) DO UPDATE SET manifest_json = excluded.manifest_json;`,
      )
      .run(
        manifest.manifestId,
        manifest.schemaVersion,
        manifest.operationId,
        manifest.projectId,
        manifest.originalProjectPath,
        manifest.packageManager,
        manifest.readiness,
        JSON.stringify(manifest),
        manifest.createdAt,
      );
  }

  getLatestHibernationManifest(projectIdOrPath: string): HibernationManifestRecord | null {
    const row = this.db
      .prepare(
        `SELECT manifest_json FROM hibernation_manifests
         WHERE project_id = ? OR original_project_path = ?
         ORDER BY created_at DESC LIMIT 1;`,
      )
      .get<{ manifest_json: string }>(projectIdOrPath, projectIdOrPath);
    if (!row) return null;
    return JSON.parse(row.manifest_json) as HibernationManifestRecord;
  }

  // ---------- Restoration Attempts & Diagnostics ----------

  recordRestorationAttempt(params: {
    attemptId: string;
    projectId: string;
    operationId: string;
    strategy: string;
    verificationLevel: RestorationVerificationLevel;
    executable: string | null;
    args: readonly string[];
    exitCode: number | null;
    scriptsDisabled: boolean;
    startedAt: string;
    completedAt: string | null;
    diagnostics: ReadonlyArray<{ severity: "info" | "warning" | "error"; message: string }>;
  }): void {
    this.db.exec("BEGIN TRANSACTION;");
    try {
      this.db
        .prepare(
          `INSERT INTO restoration_attempts (
            attempt_id, project_id, operation_id, strategy, verification_level,
            executable, args_json, exit_code, scripts_disabled, started_at, completed_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(attempt_id) DO UPDATE SET
            verification_level = excluded.verification_level,
            exit_code = excluded.exit_code,
            completed_at = excluded.completed_at;`,
        )
        .run(
          params.attemptId,
          params.projectId,
          params.operationId,
          params.strategy,
          params.verificationLevel,
          params.executable,
          JSON.stringify(params.args),
          params.exitCode,
          params.scriptsDisabled ? 1 : 0,
          params.startedAt,
          params.completedAt,
        );

      const insDiag = this.db.prepare(
        `INSERT INTO restoration_diagnostics (attempt_id, severity, message, recorded_at)
         VALUES (?, ?, ?, ?);`,
      );
      const now = new Date().toISOString();
      for (const d of params.diagnostics) {
        insDiag.run(params.attemptId, d.severity, d.message, now);
      }
      this.db.exec("COMMIT;");
    } catch (error) {
      this.db.exec("ROLLBACK;");
      throw error;
    }
  }

  // ---------- Maintenance Policies & Storage Recovery Measurements ----------

  upsertPolicy(policy: MaintenancePolicyConfig): void {
    this.db
      .prepare(
        `INSERT INTO maintenance_policies (policy_id, name, policy_json, updated_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(policy_id) DO UPDATE SET
           name = excluded.name,
           policy_json = excluded.policy_json,
           updated_at = excluded.updated_at;`,
      )
      .run(policy.policyId, policy.name, JSON.stringify(policy), policy.updatedAt);
  }

  getPolicy(policyId = "default"): MaintenancePolicyConfig | null {
    const row = this.db
      .prepare("SELECT policy_json FROM maintenance_policies WHERE policy_id = ?;")
      .get<{ policy_json: string }>(policyId);
    if (!row) return null;
    try {
      return JSON.parse(row.policy_json) as MaintenancePolicyConfig;
    } catch {
      throw new OrbitError({
        code: "INVALID_CONFIGURATION",
        message: `Stored policy "${policyId}" is corrupted.`,
        operation: "policy-load",
      });
    }
  }

  listPolicies(): MaintenancePolicyConfig[] {
    return this.db
      .prepare("SELECT policy_json FROM maintenance_policies ORDER BY policy_id ASC;")
      .all<{ policy_json: string }>()
      .map((r) => JSON.parse(r.policy_json) as MaintenancePolicyConfig);
  }

  recordMaintenanceHistory(params: {
    policyId: string;
    action: string;
    status: string;
    summary: string;
  }): void {
    this.db
      .prepare(
        `INSERT INTO maintenance_history (policy_id, action, status, summary, executed_at)
         VALUES (?, ?, ?, ?, ?);`,
      )
      .run(params.policyId, params.action, params.status, params.summary, new Date().toISOString());
  }

  saveRecoveryMeasurement(m: StorageRecoveryMeasurement): void {
    this.db
      .prepare(
        `INSERT INTO storage_recovery_measurements (
          measurement_id, operation_id, project_id, recorded_at,
          project_logical_bytes_removed, quarantined_bytes, permanently_purged_logical_bytes,
          estimated_reclaimable_bytes, observed_free_before_bytes, observed_free_after_bytes,
          observed_free_delta_bytes, confirmed_attributable_recovery_bytes, limitations_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
      )
      .run(
        m.measurementId,
        m.operationId,
        m.projectId,
        m.recordedAt,
        m.projectLogicalBytesRemoved,
        m.quarantinedBytes,
        m.permanentlyPurgedLogicalBytes,
        m.estimatedReclaimableBytes,
        m.observedVolumeFreeSpaceBeforeBytes,
        m.observedVolumeFreeSpaceAfterBytes,
        m.observedVolumeFreeSpaceDeltaBytes,
        m.confirmedAttributableRecoveryBytes,
        JSON.stringify(m.limitations),
      );
  }

  listRecoveryMeasurements(limit = 50): StorageRecoveryMeasurement[] {
    return this.db
      .prepare("SELECT * FROM storage_recovery_measurements ORDER BY recorded_at DESC LIMIT ?;")
      .all<Record<string, unknown>>(Math.max(1, Math.min(200, limit)))
      .map((row) => ({
        measurementId: String(row["measurement_id"]),
        operationId: String(row["operation_id"]),
        projectId: row["project_id"] !== null ? String(row["project_id"]) : null,
        recordedAt: String(row["recorded_at"]),
        projectLogicalBytesRemoved: String(row["project_logical_bytes_removed"]),
        quarantinedBytes: String(row["quarantined_bytes"]),
        permanentlyPurgedLogicalBytes: String(row["permanently_purged_logical_bytes"]),
        estimatedReclaimableBytes:
          row["estimated_reclaimable_bytes"] !== null
            ? String(row["estimated_reclaimable_bytes"])
            : null,
        observedVolumeFreeSpaceBeforeBytes:
          row["observed_free_before_bytes"] !== null
            ? String(row["observed_free_before_bytes"])
            : null,
        observedVolumeFreeSpaceAfterBytes:
          row["observed_free_after_bytes"] !== null
            ? String(row["observed_free_after_bytes"])
            : null,
        observedVolumeFreeSpaceDeltaBytes:
          row["observed_free_delta_bytes"] !== null
            ? String(row["observed_free_delta_bytes"])
            : null,
        confirmedAttributableRecoveryBytes:
          row["confirmed_attributable_recovery_bytes"] !== null
            ? String(row["confirmed_attributable_recovery_bytes"])
            : null,
        limitations: JSON.parse(String(row["limitations_json"] ?? "[]")) as string[],
      }));
  }
}
