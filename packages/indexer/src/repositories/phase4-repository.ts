import crypto from "node:crypto";
import type {
  DependencySharingReport,
  InstallationBenchmark,
  InstallationResult,
  MigrationPlan,
  MigrationResult,
  MigrationRollback,
  NormalizedDependencyGraph,
  OfflineReadiness,
  PackageStore,
  ProjectStoreAssociation,
} from "@orbit/types";
import type { SqlDatabaseHandle } from "../database/driver.js";

export interface MigrationFileBackupRecord {
  backupId: string;
  migrationId: string;
  relativePath: string;
  backupPath: string;
  originalSha256: string;
  appliedSha256: string | null;
  existedBefore: boolean;
  recordedAt: string;
}

/**
 * Persistence repository for Orbit Phase 04 shared dependency stores, dependency graphs,
 * installation history, migration plans/backups/rollbacks, offline readiness, sharing
 * measurements, and installation benchmarks. Stores zero raw registry credentials.
 */
export class Phase4Repository {
  private readonly db: SqlDatabaseHandle;

  constructor(db: SqlDatabaseHandle) {
    this.db = db;
  }

  upsertPackageStore(store: PackageStore): void {
    this.db
      .prepare(
        `INSERT INTO package_stores (
          store_id, backend, store_path, canonical_path, volume_id,
          package_manager_version, exists_flag, health_json, volume_json,
          usage_json, discovered_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(store_id) DO UPDATE SET
          store_path = excluded.store_path,
          canonical_path = excluded.canonical_path,
          volume_id = excluded.volume_id,
          package_manager_version = excluded.package_manager_version,
          exists_flag = excluded.exists_flag,
          health_json = excluded.health_json,
          volume_json = excluded.volume_json,
          usage_json = excluded.usage_json,
          discovered_at = excluded.discovered_at;`,
      )
      .run(
        store.identity.storeId,
        store.identity.backend,
        store.identity.storePath,
        store.identity.canonicalPath,
        store.identity.volumeId,
        store.packageManagerVersion,
        store.exists ? 1 : 0,
        JSON.stringify(store.health),
        JSON.stringify(store.volume),
        store.usage ? JSON.stringify(store.usage) : null,
        store.discoveredAt,
      );
  }

  listPackageStores(): PackageStore[] {
    return this.db
      .prepare("SELECT * FROM package_stores ORDER BY discovered_at DESC;")
      .all<Record<string, unknown>>()
      .map((row) => ({
        identity: {
          storeId: String(row["store_id"]),
          backend: String(row["backend"]) as PackageStore["identity"]["backend"],
          storePath: String(row["store_path"]),
          canonicalPath: String(row["canonical_path"]),
          volumeId: row["volume_id"] !== null ? String(row["volume_id"]) : null,
        },
        exists: Number(row["exists_flag"]) === 1,
        packageManagerVersion:
          row["package_manager_version"] !== null ? String(row["package_manager_version"]) : null,
        health: JSON.parse(String(row["health_json"])) as PackageStore["health"],
        volume: JSON.parse(String(row["volume_json"])) as PackageStore["volume"],
        usage:
          row["usage_json"] !== null
            ? (JSON.parse(String(row["usage_json"])) as PackageStore["usage"])
            : null,
        associatedProjectIds: this.listAssociatedProjectIds(String(row["store_id"])),
        crossVolumeProjectPaths: [],
        discoveredAt: String(row["discovered_at"]),
      }));
  }

  private listAssociatedProjectIds(storeId: string): string[] {
    return this.db
      .prepare("SELECT project_id FROM project_store_associations WHERE store_id = ?;")
      .all<{ project_id: string }>(storeId)
      .map((r) => r.project_id);
  }

  upsertProjectStoreAssociation(assoc: ProjectStoreAssociation): void {
    this.db
      .prepare(
        `INSERT INTO project_store_associations (
          project_id, store_id, project_path, project_volume_id,
          same_volume, recommended_method, warnings_json, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(project_id, store_id) DO UPDATE SET
          project_path = excluded.project_path,
          project_volume_id = excluded.project_volume_id,
          same_volume = excluded.same_volume,
          recommended_method = excluded.recommended_method,
          warnings_json = excluded.warnings_json,
          updated_at = excluded.updated_at;`,
      )
      .run(
        assoc.projectId,
        assoc.storeId,
        assoc.projectPath,
        assoc.projectVolumeId,
        assoc.sameVolume ? 1 : 0,
        assoc.recommendedMethod,
        JSON.stringify(assoc.warnings),
        new Date().toISOString(),
      );
  }

  saveDependencyGraph(graph: NormalizedDependencyGraph): void {
    this.db
      .prepare(
        `INSERT OR REPLACE INTO dependency_graph_snapshots (
          graph_id, project_id, project_path, backend, lockfile_path,
          lockfile_format, completeness, node_count, edge_count,
          cycles_detected, graph_json, generated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
      )
      .run(
        graph.graphId,
        graph.projectId,
        graph.projectPath,
        graph.backend,
        graph.lockfilePath,
        graph.lockfileFormat,
        graph.completeness,
        graph.nodes.length,
        graph.edges.length,
        graph.cyclesDetected,
        JSON.stringify(graph),
        graph.generatedAt,
      );
  }

  getLatestDependencyGraph(projectId: string): NormalizedDependencyGraph | null {
    const row = this.db
      .prepare(
        "SELECT graph_json FROM dependency_graph_snapshots WHERE project_id = ? ORDER BY generated_at DESC LIMIT 1;",
      )
      .get<{ graph_json: string }>(projectId);
    return row ? (JSON.parse(row.graph_json) as NormalizedDependencyGraph) : null;
  }

  recordInstallationResult(res: InstallationResult): void {
    this.db
      .prepare(
        `INSERT OR REPLACE INTO installation_operations (
          operation_id, plan_id, project_id, backend, strategy,
          executed, success, exit_code, duration_ms, command_preview,
          scripts_disabled, hooks_disabled, offline, diagnostics_json,
          sharing_json, completed_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
      )
      .run(
        res.operationId,
        res.planId,
        res.projectId,
        res.backend,
        res.strategy,
        res.executed ? 1 : 0,
        res.success ? 1 : 0,
        res.exitCode,
        Math.round(res.durationMs),
        res.commandPreview,
        res.scriptsDisabled ? 1 : 0,
        res.hooksDisabled ? 1 : 0,
        res.offline ? 1 : 0,
        JSON.stringify(res.diagnostics),
        res.sharingReport ? JSON.stringify(res.sharingReport) : null,
        res.completedAt,
      );
  }

  listInstallationResults(projectId?: string, limit = 50): InstallationResult[] {
    const rows = projectId
      ? this.db
          .prepare(
            "SELECT * FROM installation_operations WHERE project_id = ? ORDER BY completed_at DESC LIMIT ?;",
          )
          .all<Record<string, unknown>>(projectId, Math.max(1, Math.min(200, limit)))
      : this.db
          .prepare("SELECT * FROM installation_operations ORDER BY completed_at DESC LIMIT ?;")
          .all<Record<string, unknown>>(Math.max(1, Math.min(200, limit)));

    return rows.map((row) => ({
      operationId: String(row["operation_id"]),
      planId: String(row["plan_id"]),
      projectId: String(row["project_id"]),
      backend: String(row["backend"]) as InstallationResult["backend"],
      strategy: String(row["strategy"]) as InstallationResult["strategy"],
      executed: Number(row["executed"]) === 1,
      success: Number(row["success"]) === 1,
      exitCode: row["exit_code"] !== null ? Number(row["exit_code"]) : null,
      durationMs: Number(row["duration_ms"]),
      commandPreview: String(row["command_preview"]),
      scriptsDisabled: Number(row["scripts_disabled"]) === 1,
      hooksDisabled: Number(row["hooks_disabled"]) === 1,
      offline: Number(row["offline"]) === 1,
      stdoutRedacted: "",
      stderrRedacted: "",
      diagnostics: JSON.parse(
        String(row["diagnostics_json"] ?? "[]"),
      ) as InstallationResult["diagnostics"],
      sharingReport:
        row["sharing_json"] !== null
          ? (JSON.parse(String(row["sharing_json"])) as DependencySharingReport)
          : null,
      completedAt: String(row["completed_at"]),
    }));
  }

  saveMigrationPlan(plan: MigrationPlan): void {
    this.db
      .prepare(
        `INSERT INTO migration_plans (
          migration_plan_id, plan_digest, status, project_id, project_path,
          source_backend, target_backend, compatibility, manifest_fingerprint,
          lockfile_fingerprint, policy_fingerprint, plan_json, created_at, expires_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(migration_plan_id) DO UPDATE SET
          plan_digest = excluded.plan_digest,
          status = excluded.status,
          project_id = excluded.project_id,
          project_path = excluded.project_path,
          source_backend = excluded.source_backend,
          target_backend = excluded.target_backend,
          compatibility = excluded.compatibility,
          manifest_fingerprint = excluded.manifest_fingerprint,
          lockfile_fingerprint = excluded.lockfile_fingerprint,
          policy_fingerprint = excluded.policy_fingerprint,
          plan_json = excluded.plan_json,
          created_at = excluded.created_at,
          expires_at = excluded.expires_at;`,
      )
      .run(
        plan.migrationPlanId,
        plan.planDigest,
        plan.status,
        plan.projectId,
        plan.projectPath,
        plan.sourceBackend,
        plan.targetBackend,
        plan.compatibility,
        plan.manifestFingerprint,
        plan.lockfileFingerprint,
        plan.policyFingerprint,
        JSON.stringify(plan),
        plan.createdAt,
        plan.expiresAt,
      );
  }

  getMigrationPlan(migrationPlanId: string): MigrationPlan | null {
    const row = this.db
      .prepare("SELECT plan_json, status FROM migration_plans WHERE migration_plan_id = ?;")
      .get<{ plan_json: string; status: string }>(migrationPlanId);
    if (!row) return null;
    const plan = JSON.parse(row.plan_json) as MigrationPlan;
    return { ...plan, status: row.status as MigrationPlan["status"] };
  }

  listMigrationPlans(limit = 50): MigrationPlan[] {
    return this.db
      .prepare("SELECT plan_json, status FROM migration_plans ORDER BY created_at DESC LIMIT ?;")
      .all<{ plan_json: string; status: string }>(Math.max(1, Math.min(200, limit)))
      .map((row) => ({
        ...(JSON.parse(row.plan_json) as MigrationPlan),
        status: row.status as MigrationPlan["status"],
      }));
  }

  updateMigrationPlanStatus(migrationPlanId: string, status: MigrationPlan["status"]): void {
    const cur = this.getMigrationPlan(migrationPlanId);
    if (!cur) return;
    const next = { ...cur, status };
    this.db
      .prepare("UPDATE migration_plans SET status = ?, plan_json = ? WHERE migration_plan_id = ?;")
      .run(status, JSON.stringify(next), migrationPlanId);
  }

  saveMigrationResult(result: MigrationResult): void {
    this.db
      .prepare(
        `INSERT INTO migration_operations (
          migration_id, migration_plan_id, project_id, status, rollback_level,
          backup_dir, quarantine_id, result_json, started_at, completed_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(migration_id) DO UPDATE SET
          migration_plan_id = excluded.migration_plan_id,
          project_id = excluded.project_id,
          status = excluded.status,
          rollback_level = excluded.rollback_level,
          backup_dir = excluded.backup_dir,
          quarantine_id = excluded.quarantine_id,
          result_json = excluded.result_json,
          started_at = excluded.started_at,
          completed_at = excluded.completed_at;`,
      )
      .run(
        result.migrationId,
        result.migrationPlanId,
        result.projectId,
        result.status,
        result.rollbackLevel,
        result.backupDir,
        result.quarantineId,
        JSON.stringify(result),
        result.startedAt,
        result.completedAt,
      );
  }

  getMigrationResult(migrationId: string): MigrationResult | null {
    const row = this.db
      .prepare("SELECT result_json FROM migration_operations WHERE migration_id = ?;")
      .get<{ result_json: string }>(migrationId);
    return row ? (JSON.parse(row.result_json) as MigrationResult) : null;
  }

  listMigrationResults(limit = 50): MigrationResult[] {
    return this.db
      .prepare("SELECT result_json FROM migration_operations ORDER BY started_at DESC LIMIT ?;")
      .all<{ result_json: string }>(Math.max(1, Math.min(200, limit)))
      .map((row) => JSON.parse(row.result_json) as MigrationResult);
  }

  saveMigrationFileBackup(rec: MigrationFileBackupRecord): void {
    this.db
      .prepare(
        `INSERT OR REPLACE INTO migration_file_backups (
          backup_id, migration_id, relative_path, backup_path,
          original_sha256, applied_sha256, existed_before, recorded_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?);`,
      )
      .run(
        rec.backupId,
        rec.migrationId,
        rec.relativePath,
        rec.backupPath,
        rec.originalSha256,
        rec.appliedSha256,
        rec.existedBefore ? 1 : 0,
        rec.recordedAt,
      );
  }

  listMigrationFileBackups(migrationId: string): MigrationFileBackupRecord[] {
    return this.db
      .prepare(
        "SELECT * FROM migration_file_backups WHERE migration_id = ? ORDER BY recorded_at ASC;",
      )
      .all<Record<string, unknown>>(migrationId)
      .map((row) => ({
        backupId: String(row["backup_id"]),
        migrationId: String(row["migration_id"]),
        relativePath: String(row["relative_path"]),
        backupPath: String(row["backup_path"]),
        originalSha256: String(row["original_sha256"]),
        appliedSha256: row["applied_sha256"] !== null ? String(row["applied_sha256"]) : null,
        existedBefore: Number(row["existed_before"]) === 1,
        recordedAt: String(row["recorded_at"]),
      }));
  }

  saveMigrationRollback(rb: MigrationRollback): void {
    this.db
      .prepare(
        `INSERT OR REPLACE INTO migration_rollbacks (
          rollback_id, migration_id, project_id, status, rollback_level, result_json, executed_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?);`,
      )
      .run(
        rb.rollbackId,
        rb.migrationId,
        rb.projectId,
        rb.status,
        rb.rollbackLevel,
        JSON.stringify(rb),
        rb.executedAt,
      );
  }

  listMigrationRollbacks(limit = 50): MigrationRollback[] {
    return this.db
      .prepare("SELECT result_json FROM migration_rollbacks ORDER BY executed_at DESC LIMIT ?;")
      .all<{ result_json: string }>(Math.max(1, Math.min(200, limit)))
      .map((row) => JSON.parse(row.result_json) as MigrationRollback);
  }

  upsertOfflineReadiness(rec: OfflineReadiness): void {
    this.db
      .prepare(
        `INSERT INTO offline_readiness (
          project_id, project_path, backend, state, store_path,
          last_verified_at, record_json, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(project_id) DO UPDATE SET
          project_path = excluded.project_path,
          backend = excluded.backend,
          state = excluded.state,
          store_path = excluded.store_path,
          last_verified_at = excluded.last_verified_at,
          record_json = excluded.record_json,
          updated_at = excluded.updated_at;`,
      )
      .run(
        rec.projectId,
        rec.projectPath,
        rec.backend,
        rec.state,
        rec.storePath,
        rec.lastVerifiedAt,
        JSON.stringify(rec),
        new Date().toISOString(),
      );
  }

  listOfflineReadiness(): OfflineReadiness[] {
    return this.db
      .prepare("SELECT record_json FROM offline_readiness ORDER BY updated_at DESC;")
      .all<{ record_json: string }>()
      .map((row) => JSON.parse(row.record_json) as OfflineReadiness);
  }

  saveSharingReport(report: DependencySharingReport): string {
    const measurementId = `share_${crypto.randomBytes(6).toString("hex")}`;
    this.db
      .prepare(
        `INSERT INTO dependency_sharing_measurements (
          measurement_id, project_id, scope_path, backend, sharing_state, report_json, measured_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?);`,
      )
      .run(
        measurementId,
        report.projectId,
        report.scopePath,
        report.backend,
        report.sharingState,
        JSON.stringify(report),
        report.measuredAt,
      );
    return measurementId;
  }

  listSharingReports(limit = 50): DependencySharingReport[] {
    return this.db
      .prepare(
        "SELECT report_json FROM dependency_sharing_measurements ORDER BY measured_at DESC LIMIT ?;",
      )
      .all<{ report_json: string }>(Math.max(1, Math.min(200, limit)))
      .map((row) => JSON.parse(row.report_json) as DependencySharingReport);
  }

  saveBenchmark(bench: InstallationBenchmark): void {
    const benchmarkId = `bench_${crypto.randomBytes(6).toString("hex")}`;
    this.db
      .prepare(
        `INSERT INTO installation_benchmarks (
          benchmark_id, scenario, backend, store_mode, result_json, recorded_at
        ) VALUES (?, ?, ?, ?, ?, ?);`,
      )
      .run(
        benchmarkId,
        bench.scenario,
        bench.backend,
        bench.storeMode,
        JSON.stringify(bench),
        new Date().toISOString(),
      );
  }
}
