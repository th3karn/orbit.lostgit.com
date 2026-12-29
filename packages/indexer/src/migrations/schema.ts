import { OrbitError } from "@orbit/types";
import type { SqlDatabaseHandle } from "../database/driver.js";

export const CURRENT_INDEX_SCHEMA_VERSION = 3;

interface MigrationSpec {
  version: number;
  description: string;
  sql: string;
}

const MIGRATIONS: readonly MigrationSpec[] = [
  {
    version: 1,
    description: "Initial Orbit Phase 02 storage intelligence index schema",
    sql: `
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        applied_at TEXT NOT NULL,
        description TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS scan_roots (
        root_id TEXT PRIMARY KEY,
        root_path TEXT NOT NULL UNIQUE,
        last_scanned_at TEXT
      );

      CREATE TABLE IF NOT EXISTS scan_sessions (
        session_id TEXT PRIMARY KEY,
        root_id TEXT NOT NULL,
        started_at TEXT NOT NULL,
        completed_at TEXT,
        status TEXT NOT NULL,
        mode TEXT NOT NULL,
        scope TEXT NOT NULL,
        config_fingerprint TEXT NOT NULL,
        completeness TEXT NOT NULL,
        project_count INTEGER NOT NULL DEFAULT 0,
        package_count INTEGER NOT NULL DEFAULT 0,
        files_observed INTEGER NOT NULL DEFAULT 0,
        FOREIGN KEY (root_id) REFERENCES scan_roots(root_id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS projects (
        project_id TEXT PRIMARY KEY,
        root_id TEXT NOT NULL,
        name TEXT NOT NULL,
        canonical_path TEXT NOT NULL UNIQUE,
        package_manager TEXT NOT NULL,
        frameworks_json TEXT NOT NULL,
        last_modified_at TEXT,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (root_id) REFERENCES scan_roots(root_id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS project_snapshots (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        session_id TEXT NOT NULL,
        project_id TEXT NOT NULL,
        logical_dependency_bytes TEXT NOT NULL,
        logical_cache_bytes TEXT NOT NULL,
        logical_build_bytes TEXT NOT NULL,
        physical_bytes TEXT,
        scan_completeness TEXT NOT NULL,
        warnings_json TEXT NOT NULL,
        FOREIGN KEY (session_id) REFERENCES scan_sessions(session_id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS filesystem_volumes (
        volume_id TEXT PRIMARY KEY,
        filesystem_type TEXT,
        supports_inodes INTEGER NOT NULL,
        supports_hard_links INTEGER NOT NULL,
        supports_physical_allocation INTEGER NOT NULL,
        notes_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS file_identities (
        identity_key TEXT PRIMARY KEY,
        volume_id TEXT NOT NULL,
        file_id TEXT NOT NULL,
        logical_bytes TEXT NOT NULL,
        allocated_bytes TEXT,
        reported_nlink INTEGER NOT NULL,
        observed_link_count INTEGER NOT NULL,
        first_observed_path TEXT NOT NULL,
        last_seen_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS file_observations (
        observation_key TEXT PRIMARY KEY,
        root_id TEXT NOT NULL,
        session_id TEXT NOT NULL,
        project_id TEXT,
        identity_key TEXT,
        path TEXT NOT NULL,
        category TEXT NOT NULL,
        logical_bytes TEXT NOT NULL,
        mtime_ms TEXT NOT NULL,
        last_seen_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS content_hashes (
        cache_key TEXT PRIMARY KEY,
        volume_id TEXT NOT NULL,
        file_id TEXT,
        path TEXT NOT NULL,
        logical_bytes TEXT NOT NULL,
        mtime_ms TEXT NOT NULL,
        ctime_ms TEXT,
        sha256 TEXT NOT NULL,
        verified_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS package_instances (
        instance_id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL,
        project_id TEXT NOT NULL,
        name TEXT NOT NULL,
        version TEXT NOT NULL,
        location TEXT NOT NULL,
        layout TEXT NOT NULL,
        logical_bytes TEXT NOT NULL,
        allocated_bytes TEXT,
        content_fingerprint_sha256 TEXT,
        FOREIGN KEY (session_id) REFERENCES scan_sessions(session_id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS package_references (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        session_id TEXT NOT NULL,
        project_id TEXT NOT NULL,
        package_name TEXT NOT NULL,
        version_spec TEXT NOT NULL,
        section TEXT NOT NULL,
        FOREIGN KEY (session_id) REFERENCES scan_sessions(session_id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS duplicate_groups (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        session_id TEXT NOT NULL,
        group_id TEXT NOT NULL,
        logical_bytes TEXT NOT NULL,
        distinct_identity_count INTEGER NOT NULL,
        observed_path_count INTEGER NOT NULL,
        verification_level TEXT NOT NULL,
        sha256 TEXT,
        FOREIGN KEY (session_id) REFERENCES scan_sessions(session_id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS duplicate_members (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        session_id TEXT NOT NULL,
        group_id TEXT NOT NULL,
        path TEXT NOT NULL,
        identity_key TEXT,
        project_id TEXT,
        category TEXT NOT NULL,
        FOREIGN KEY (session_id) REFERENCES scan_sessions(session_id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS storage_snapshots (
        snapshot_id TEXT PRIMARY KEY,
        root_path TEXT NOT NULL,
        scope TEXT NOT NULL,
        created_at TEXT NOT NULL,
        mode TEXT NOT NULL,
        completeness TEXT NOT NULL,
        config_fingerprint TEXT NOT NULL,
        project_count INTEGER NOT NULL,
        package_count INTEGER NOT NULL,
        logical_dependency_bytes TEXT NOT NULL,
        logical_cache_bytes TEXT NOT NULL,
        logical_build_bytes TEXT NOT NULL,
        unique_identity_bytes TEXT NOT NULL,
        allocated_bytes TEXT,
        duplicate_logical_bytes TEXT NOT NULL,
        project_totals_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS recommendations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        session_id TEXT NOT NULL,
        recommendation_id TEXT NOT NULL,
        category TEXT NOT NULL,
        title TEXT NOT NULL,
        opportunity_bytes TEXT NOT NULL,
        overlap_adjusted_bytes TEXT NOT NULL,
        confidence TEXT NOT NULL,
        risk TEXT NOT NULL,
        FOREIGN KEY (session_id) REFERENCES scan_sessions(session_id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS scan_diagnostics (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        session_id TEXT NOT NULL,
        code TEXT NOT NULL,
        message TEXT NOT NULL,
        path TEXT,
        recoverable INTEGER NOT NULL,
        FOREIGN KEY (session_id) REFERENCES scan_sessions(session_id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_content_hashes_lookup ON content_hashes(volume_id, file_id, logical_bytes);
      CREATE INDEX IF NOT EXISTS idx_file_obs_session ON file_observations(session_id);
      CREATE INDEX IF NOT EXISTS idx_snapshots_root_created ON storage_snapshots(root_path, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_pkg_instances_session ON package_instances(session_id);
      CREATE INDEX IF NOT EXISTS idx_project_snapshots_session ON project_snapshots(session_id);
    `,
  },
  {
    version: 2,
    description:
      "Phase 03 project lifecycle, cleanup plans, journals, locks, quarantine, hibernation, policies, and storage recovery schema",
    sql: `
      CREATE TABLE IF NOT EXISTS project_lifecycle (
        project_id TEXT PRIMARY KEY,
        canonical_path TEXT NOT NULL UNIQUE,
        state TEXT NOT NULL,
        last_operation_id TEXT,
        last_transition_reason TEXT NOT NULL,
        evidence_json TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        last_restored_at TEXT,
        last_hibernated_at TEXT
      );

      CREATE TABLE IF NOT EXISTS project_protections (
        protection_id TEXT PRIMARY KEY,
        project_id TEXT,
        target_path TEXT NOT NULL,
        canonical_path TEXT NOT NULL,
        scope TEXT NOT NULL,
        relative_target TEXT,
        reason TEXT NOT NULL,
        created_at TEXT NOT NULL,
        created_by TEXT NOT NULL,
        UNIQUE(canonical_path, scope)
      );

      CREATE TABLE IF NOT EXISTS cleanup_plans (
        plan_id TEXT PRIMARY KEY,
        schema_version TEXT NOT NULL,
        plan_digest TEXT NOT NULL,
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        operation_type TEXT NOT NULL,
        hibernation_mode TEXT,
        recovery_strategy TEXT NOT NULL,
        status TEXT NOT NULL,
        policy_fingerprint TEXT NOT NULL,
        dry_run_only INTEGER NOT NULL DEFAULT 1,
        plan_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS cleanup_candidates (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        plan_id TEXT NOT NULL,
        candidate_id TEXT NOT NULL,
        project_id TEXT NOT NULL,
        relative_path TEXT NOT NULL,
        target_path TEXT NOT NULL,
        candidate_identity TEXT,
        category TEXT NOT NULL,
        risk TEXT NOT NULL,
        eligible INTEGER NOT NULL,
        logical_bytes TEXT NOT NULL,
        blocked_reason TEXT,
        FOREIGN KEY (plan_id) REFERENCES cleanup_plans(plan_id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS cleanup_authorizations (
        authorization_id TEXT PRIMARY KEY,
        plan_id TEXT NOT NULL,
        plan_digest TEXT NOT NULL,
        authorized_at TEXT NOT NULL,
        authorized_by TEXT NOT NULL,
        scope_projects_json TEXT NOT NULL,
        permanent_acknowledged INTEGER NOT NULL DEFAULT 0,
        expires_at TEXT NOT NULL,
        FOREIGN KEY (plan_id) REFERENCES cleanup_plans(plan_id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS operation_journals (
        operation_id TEXT PRIMARY KEY,
        plan_id TEXT,
        authorization_id TEXT,
        project_id TEXT,
        operation_type TEXT NOT NULL,
        status TEXT NOT NULL,
        source_path TEXT NOT NULL,
        source_identity TEXT,
        relative_path TEXT,
        destination_path TEXT,
        recovery_strategy TEXT NOT NULL,
        precondition_json TEXT NOT NULL,
        verification_json TEXT,
        recovery_available INTEGER NOT NULL DEFAULT 0,
        failure_message TEXT,
        started_at TEXT NOT NULL,
        completed_at TEXT
      );

      CREATE TABLE IF NOT EXISTS operation_steps (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        operation_id TEXT NOT NULL,
        step_name TEXT NOT NULL,
        status TEXT NOT NULL,
        detail TEXT,
        recorded_at TEXT NOT NULL,
        FOREIGN KEY (operation_id) REFERENCES operation_journals(operation_id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS operation_locks (
        lock_key TEXT PRIMARY KEY,
        operation_id TEXT NOT NULL,
        owner_pid INTEGER NOT NULL,
        hostname TEXT NOT NULL,
        acquired_at TEXT NOT NULL,
        scope TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS hibernation_manifests (
        manifest_id TEXT PRIMARY KEY,
        schema_version TEXT NOT NULL,
        operation_id TEXT NOT NULL,
        project_id TEXT NOT NULL,
        original_project_path TEXT NOT NULL,
        package_manager TEXT NOT NULL,
        readiness TEXT NOT NULL,
        manifest_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS quarantine_entries (
        quarantine_id TEXT PRIMARY KEY,
        operation_id TEXT NOT NULL,
        plan_id TEXT NOT NULL,
        project_id TEXT NOT NULL,
        project_name TEXT NOT NULL,
        original_root_path TEXT NOT NULL,
        original_relative_path TEXT NOT NULL,
        original_target_path TEXT NOT NULL,
        original_identity TEXT,
        original_volume_id TEXT,
        quarantine_path TEXT NOT NULL UNIQUE,
        quarantine_identity TEXT,
        quarantine_volume_id TEXT,
        logical_bytes TEXT NOT NULL,
        allocated_bytes TEXT,
        status TEXT NOT NULL,
        created_at TEXT NOT NULL,
        retention_days INTEGER NOT NULL,
        expires_at TEXT NOT NULL,
        verified_ownership INTEGER NOT NULL DEFAULT 1,
        restored_at TEXT,
        purged_at TEXT
      );

      CREATE TABLE IF NOT EXISTS restoration_attempts (
        attempt_id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        operation_id TEXT NOT NULL,
        strategy TEXT NOT NULL,
        verification_level TEXT NOT NULL,
        executable TEXT,
        args_json TEXT NOT NULL,
        exit_code INTEGER,
        scripts_disabled INTEGER NOT NULL DEFAULT 1,
        started_at TEXT NOT NULL,
        completed_at TEXT
      );

      CREATE TABLE IF NOT EXISTS restoration_diagnostics (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        attempt_id TEXT NOT NULL,
        severity TEXT NOT NULL,
        message TEXT NOT NULL,
        recorded_at TEXT NOT NULL,
        FOREIGN KEY (attempt_id) REFERENCES restoration_attempts(attempt_id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS maintenance_policies (
        policy_id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        policy_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS maintenance_history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        policy_id TEXT NOT NULL,
        action TEXT NOT NULL,
        status TEXT NOT NULL,
        summary TEXT NOT NULL,
        executed_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS storage_recovery_measurements (
        measurement_id TEXT PRIMARY KEY,
        operation_id TEXT NOT NULL,
        project_id TEXT,
        recorded_at TEXT NOT NULL,
        project_logical_bytes_removed TEXT NOT NULL,
        quarantined_bytes TEXT NOT NULL,
        permanently_purged_logical_bytes TEXT NOT NULL,
        estimated_reclaimable_bytes TEXT,
        observed_free_before_bytes TEXT,
        observed_free_after_bytes TEXT,
        observed_free_delta_bytes TEXT,
        confirmed_attributable_recovery_bytes TEXT,
        limitations_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS operation_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        operation_id TEXT,
        event_type TEXT NOT NULL,
        message TEXT NOT NULL,
        recorded_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_proj_lifecycle_state ON project_lifecycle(state);
      CREATE INDEX IF NOT EXISTS idx_journals_status ON operation_journals(status, started_at DESC);
      CREATE INDEX IF NOT EXISTS idx_quarantine_status ON quarantine_entries(status, project_id);
      CREATE INDEX IF NOT EXISTS idx_plans_status ON cleanup_plans(status, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_hib_manifests_proj ON hibernation_manifests(project_id, created_at DESC);
    `,
  },
  {
    version: 3,
    description:
      "Orbit Phase 04 shared dependency stores, graphs, installations, migrations, and offline readiness",
    sql: `
      CREATE TABLE IF NOT EXISTS package_stores (
        store_id TEXT PRIMARY KEY,
        backend TEXT NOT NULL,
        store_path TEXT NOT NULL,
        canonical_path TEXT NOT NULL,
        volume_id TEXT,
        package_manager_version TEXT,
        exists_flag INTEGER NOT NULL,
        health_json TEXT NOT NULL,
        volume_json TEXT NOT NULL,
        usage_json TEXT,
        discovered_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS project_store_associations (
        project_id TEXT NOT NULL,
        store_id TEXT NOT NULL,
        project_path TEXT NOT NULL,
        project_volume_id TEXT,
        same_volume INTEGER NOT NULL,
        recommended_method TEXT NOT NULL,
        warnings_json TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (project_id, store_id),
        FOREIGN KEY (store_id) REFERENCES package_stores(store_id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS dependency_graph_snapshots (
        graph_id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        project_path TEXT NOT NULL,
        backend TEXT NOT NULL,
        lockfile_path TEXT,
        lockfile_format TEXT,
        completeness TEXT NOT NULL,
        node_count INTEGER NOT NULL,
        edge_count INTEGER NOT NULL,
        cycles_detected INTEGER NOT NULL,
        graph_json TEXT NOT NULL,
        generated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS installation_operations (
        operation_id TEXT PRIMARY KEY,
        plan_id TEXT NOT NULL,
        project_id TEXT NOT NULL,
        backend TEXT NOT NULL,
        strategy TEXT NOT NULL,
        executed INTEGER NOT NULL,
        success INTEGER NOT NULL,
        exit_code INTEGER,
        duration_ms INTEGER NOT NULL,
        command_preview TEXT NOT NULL,
        scripts_disabled INTEGER NOT NULL,
        hooks_disabled INTEGER NOT NULL,
        offline INTEGER NOT NULL,
        diagnostics_json TEXT NOT NULL,
        sharing_json TEXT,
        completed_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS migration_plans (
        migration_plan_id TEXT PRIMARY KEY,
        plan_digest TEXT NOT NULL,
        status TEXT NOT NULL,
        project_id TEXT NOT NULL,
        project_path TEXT NOT NULL,
        source_backend TEXT NOT NULL,
        target_backend TEXT NOT NULL,
        compatibility TEXT NOT NULL,
        manifest_fingerprint TEXT NOT NULL,
        lockfile_fingerprint TEXT NOT NULL,
        policy_fingerprint TEXT NOT NULL,
        plan_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS migration_operations (
        migration_id TEXT PRIMARY KEY,
        migration_plan_id TEXT NOT NULL,
        project_id TEXT NOT NULL,
        status TEXT NOT NULL,
        rollback_level TEXT NOT NULL,
        backup_dir TEXT,
        quarantine_id TEXT,
        result_json TEXT NOT NULL,
        started_at TEXT NOT NULL,
        completed_at TEXT NOT NULL,
        FOREIGN KEY (migration_plan_id) REFERENCES migration_plans(migration_plan_id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS migration_file_backups (
        backup_id TEXT PRIMARY KEY,
        migration_id TEXT NOT NULL,
        relative_path TEXT NOT NULL,
        backup_path TEXT NOT NULL,
        original_sha256 TEXT NOT NULL,
        applied_sha256 TEXT,
        existed_before INTEGER NOT NULL,
        recorded_at TEXT NOT NULL,
        FOREIGN KEY (migration_id) REFERENCES migration_operations(migration_id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS migration_rollbacks (
        rollback_id TEXT PRIMARY KEY,
        migration_id TEXT NOT NULL,
        project_id TEXT NOT NULL,
        status TEXT NOT NULL,
        rollback_level TEXT NOT NULL,
        result_json TEXT NOT NULL,
        executed_at TEXT NOT NULL,
        FOREIGN KEY (migration_id) REFERENCES migration_operations(migration_id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS offline_readiness (
        project_id TEXT PRIMARY KEY,
        project_path TEXT NOT NULL,
        backend TEXT NOT NULL,
        state TEXT NOT NULL,
        store_path TEXT,
        last_verified_at TEXT,
        record_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS dependency_sharing_measurements (
        measurement_id TEXT PRIMARY KEY,
        project_id TEXT,
        scope_path TEXT NOT NULL,
        backend TEXT NOT NULL,
        sharing_state TEXT NOT NULL,
        report_json TEXT NOT NULL,
        measured_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS installation_benchmarks (
        benchmark_id TEXT PRIMARY KEY,
        scenario TEXT NOT NULL,
        backend TEXT NOT NULL,
        store_mode TEXT NOT NULL,
        result_json TEXT NOT NULL,
        recorded_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_stores_backend ON package_stores(backend);
      CREATE INDEX IF NOT EXISTS idx_graphs_project ON dependency_graph_snapshots(project_id, generated_at DESC);
      CREATE INDEX IF NOT EXISTS idx_install_ops_proj ON installation_operations(project_id, completed_at DESC);
      CREATE INDEX IF NOT EXISTS idx_mig_plans_status ON migration_plans(status, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_mig_ops_proj ON migration_operations(project_id, started_at DESC);
      CREATE INDEX IF NOT EXISTS idx_sharing_proj ON dependency_sharing_measurements(project_id, measured_at DESC);
    `,
  },
];

export function runSchemaMigrations(db: SqlDatabaseHandle): number {
  const hasMigrationsTable = db
    .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='schema_migrations';")
    .get<{ name?: string }>();

  let currentVersion = 0;
  if (hasMigrationsTable) {
    const row = db
      .prepare("SELECT MAX(version) AS max_ver FROM schema_migrations;")
      .get<{ max_ver: number | null }>();
    currentVersion = Number(row?.max_ver ?? 0);
  }

  if (currentVersion > CURRENT_INDEX_SCHEMA_VERSION) {
    throw new OrbitError({
      code: "INVALID_CONFIGURATION",
      message: `SQLite index schema version (${currentVersion}) is newer than supported version (${CURRENT_INDEX_SCHEMA_VERSION}). Upgrade Orbit CLI or rebuild the index.`,
      operation: "index-migrate",
      safeContext: { currentVersion, supportedVersion: CURRENT_INDEX_SCHEMA_VERSION },
    });
  }

  for (const migration of MIGRATIONS) {
    if (migration.version <= currentVersion) {
      continue;
    }

    db.exec("BEGIN TRANSACTION;");
    try {
      db.exec(migration.sql);
      db.prepare(
        "INSERT INTO schema_migrations (version, applied_at, description) VALUES (?, ?, ?);",
      ).run(migration.version, new Date().toISOString(), migration.description);
      db.exec("COMMIT;");
      currentVersion = migration.version;
    } catch (error) {
      db.exec("ROLLBACK;");
      throw new OrbitError({
        code: "FILESYSTEM_ERROR",
        message: `Failed applying index schema migration v${migration.version}: ${(error as Error).message}`,
        operation: "index-migrate",
        safeContext: { targetVersion: migration.version },
        cause: error,
      });
    }
  }

  return currentVersion;
}
