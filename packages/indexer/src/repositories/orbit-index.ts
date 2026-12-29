import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { normalizePathKey } from "@orbit/config";
import { resolveOrbitAppDataDir } from "@orbit/config/node";
import type {
  DuplicateFilesReport,
  IndexHealthStatus,
  IndexStats,
  InstalledPackageInstance,
  OrbitAnalysisBundle,
  OrbitErrorCode,
  SnapshotComparison,
  StorageSnapshot,
  TrackedFileIdentity,
} from "@orbit/types";
import { OrbitError, parseBigIntBytes } from "@orbit/types";
import { openSqliteDatabase, type SqlDatabaseHandle } from "../database/driver.js";
import { Phase3Repository } from "./phase3-repository.js";
import { Phase4Repository } from "./phase4-repository.js";
import {
  buildContentHashCacheKey,
  lookupVerifiedContentHash,
  pruneRetainedSessions,
  upsertContentHashes,
  type CachedContentHashRecord,
} from "../incremental/cache.js";
import { CURRENT_INDEX_SCHEMA_VERSION, runSchemaMigrations } from "../migrations/schema.js";
import { compareStorageSnapshots, type SnapshotProjectTotal } from "../snapshots/history.js";

export function resolveDefaultIndexPath(customPath?: string): string {
  if (customPath) {
    return path.resolve(customPath);
  }
  return path.join(resolveOrbitAppDataDir(), "index.db");
}

function makeRootId(rootPath: string): string {
  return `root_${crypto.createHash("sha256").update(normalizePathKey(rootPath)).digest("hex").slice(0, 16)}`;
}

export interface PersistAnalysisInput {
  bundle: OrbitAnalysisBundle;
  scope: string;
  configFingerprint: string;
  identities: readonly TrackedFileIdentity[];
  installedPackages: readonly InstalledPackageInstance[];
  declaredReferences: ReadonlyArray<{
    projectId: string;
    packageName: string;
    versionSpec: string;
    section: string;
  }>;
  newlyHashedFiles?: readonly CachedContentHashRecord[] | undefined;
}

/**
 * Persistent local storage intelligence index stored exclusively inside Orbit's application data
 * directory (`%LOCALAPPDATA%\LostGit\Orbit\` on Windows or XDG/macOS equivalents), never inside
 * scanned developer projects.
 */
export class OrbitIndexStore {
  readonly databasePath: string;
  private readonly db: SqlDatabaseHandle;
  readonly schemaVersion: number;
  readonly phase3: Phase3Repository;
  readonly phase4: Phase4Repository;

  private constructor(databasePath: string, db: SqlDatabaseHandle, schemaVersion: number) {
    this.databasePath = databasePath;
    this.db = db;
    this.schemaVersion = schemaVersion;
    this.phase3 = new Phase3Repository(db);
    this.phase4 = new Phase4Repository(db);
  }

  static async open(
    customPath?: string,
    options: { preferredDriver?: "node:sqlite" | "sql.js" } = {},
  ): Promise<OrbitIndexStore> {
    const databasePath =
      customPath === ":memory:" ? ":memory:" : resolveDefaultIndexPath(customPath);
    const db = await openSqliteDatabase(databasePath, options);
    const schemaVersion = runSchemaMigrations(db);
    return new OrbitIndexStore(databasePath, db, schemaVersion);
  }

  async rebuild(): Promise<void> {
    const tables = [
      "scan_diagnostics",
      "recommendations",
      "storage_snapshots",
      "duplicate_members",
      "duplicate_groups",
      "package_references",
      "package_instances",
      "content_hashes",
      "file_observations",
      "file_identities",
      "filesystem_volumes",
      "project_snapshots",
      "projects",
      "scan_sessions",
      "scan_roots",
    ];
    this.db.exec("BEGIN TRANSACTION;");
    try {
      for (const table of tables) {
        this.db.exec(`DELETE FROM ${table};`);
      }
      this.db.exec("COMMIT;");
    } catch (error) {
      this.db.exec("ROLLBACK;");
      throw error;
    }
    await this.db.flush();
  }

  lookupCachedHash(params: {
    volumeId: string;
    fileId: string | null;
    path: string;
    logicalBytes: bigint;
    mtimeMs: string;
  }): string | null {
    return lookupVerifiedContentHash(this.db, params);
  }

  recordContentHashes(records: readonly CachedContentHashRecord[]): void {
    upsertContentHashes(this.db, records);
  }

  async persistAnalysis(input: PersistAnalysisInput): Promise<StorageSnapshot> {
    const { bundle } = input;
    const rootId = makeRootId(bundle.rootPath);
    const now = bundle.generatedAt;
    const sessionId = `sess_${crypto.randomBytes(6).toString("hex")}`;
    const snapshotId = `snap_${crypto.randomBytes(6).toString("hex")}`;
    const completeness = bundle.projects.some((p) => p.scanCompleteness === "partial")
      ? ("partial" as const)
      : ("complete" as const);

    const projectTotals: SnapshotProjectTotal[] = bundle.projects.map((p) => {
      const total =
        BigInt(p.logicalDependencyBytes ?? 0) +
        BigInt(p.logicalCacheBytes ?? 0) +
        BigInt(p.logicalBuildBytes ?? 0);
      return {
        projectId: p.id,
        projectName: p.name,
        canonicalPath: p.canonicalPath ?? p.path,
        totalLogicalBytes: total.toString(10),
      };
    });

    const snapshot: StorageSnapshot = {
      snapshotId,
      rootPath: bundle.rootPath,
      scope: input.scope,
      createdAt: now,
      mode: bundle.mode,
      completeness,
      configFingerprint: input.configFingerprint,
      projectCount: bundle.projects.length,
      packageCount: bundle.packages.totalPackageInstances,
      logicalDependencyBytes: bundle.measurements.logicalStorage.bytes
        ? BigInt(bundle.storageReport.logicalDependencyBytes ?? 0).toString(10)
        : "0",
      logicalCacheBytes: BigInt(bundle.storageReport.logicalCacheBytes ?? 0).toString(10),
      logicalBuildBytes: BigInt(bundle.storageReport.logicalBuildBytes ?? 0).toString(10),
      uniqueIdentityBytes: bundle.measurements.uniqueIdentityStorage.bytes ?? "0",
      allocatedBytes: bundle.measurements.allocatedStorage.bytes,
      duplicateLogicalBytes: bundle.duplicates.totalDuplicateLogicalBytes,
    };

    this.db.exec("BEGIN TRANSACTION;");
    try {
      this.db
        .prepare(
          `INSERT INTO scan_roots (root_id, root_path, last_scanned_at)
           VALUES (?, ?, ?)
           ON CONFLICT(root_path) DO UPDATE SET last_scanned_at = excluded.last_scanned_at;`,
        )
        .run(rootId, bundle.rootPath, now);

      this.db
        .prepare(
          `INSERT INTO scan_sessions (
            session_id, root_id, started_at, completed_at, status, mode, scope,
            config_fingerprint, completeness, project_count, package_count, files_observed
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
        )
        .run(
          sessionId,
          rootId,
          now,
          now,
          "completed",
          bundle.mode,
          input.scope,
          input.configFingerprint,
          completeness,
          bundle.projects.length,
          bundle.packages.totalPackageInstances,
          bundle.incrementalStats.filesObserved,
        );

      const upsertProject = this.db.prepare(
        `INSERT INTO projects (
          project_id, root_id, name, canonical_path, package_manager, frameworks_json, last_modified_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(canonical_path) DO UPDATE SET
          name = excluded.name,
          package_manager = excluded.package_manager,
          frameworks_json = excluded.frameworks_json,
          last_modified_at = excluded.last_modified_at,
          updated_at = excluded.updated_at;`,
      );
      const insertProjectSnap = this.db.prepare(
        `INSERT INTO project_snapshots (
          session_id, project_id, logical_dependency_bytes, logical_cache_bytes,
          logical_build_bytes, physical_bytes, scan_completeness, warnings_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?);`,
      );

      for (const proj of bundle.projects) {
        upsertProject.run(
          proj.id,
          rootId,
          proj.name,
          proj.canonicalPath ?? proj.path,
          proj.packageManager,
          JSON.stringify(proj.frameworks),
          proj.lastModifiedAt,
          now,
        );
        insertProjectSnap.run(
          sessionId,
          proj.id,
          String(proj.logicalDependencyBytes ?? 0),
          String(proj.logicalCacheBytes ?? 0),
          String(proj.logicalBuildBytes ?? 0),
          proj.physicalSizeBytes !== null ? String(proj.physicalSizeBytes) : null,
          proj.scanCompleteness ?? "complete",
          JSON.stringify(proj.warnings),
        );
      }

      const upsertIdentity = this.db.prepare(
        `INSERT INTO file_identities (
          identity_key, volume_id, file_id, logical_bytes, allocated_bytes,
          reported_nlink, observed_link_count, first_observed_path, last_seen_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(identity_key) DO UPDATE SET
          allocated_bytes = excluded.allocated_bytes,
          reported_nlink = excluded.reported_nlink,
          observed_link_count = excluded.observed_link_count,
          last_seen_at = excluded.last_seen_at;`,
      );
      for (const idItem of input.identities) {
        upsertIdentity.run(
          idItem.identityKey,
          idItem.volumeId,
          idItem.fileId,
          idItem.logicalBytes,
          idItem.allocatedBytes,
          idItem.reportedNlink,
          idItem.observedLinkCount,
          idItem.firstObservedPath,
          now,
        );
      }

      const insertPkg = this.db.prepare(
        `INSERT INTO package_instances (
          instance_id, session_id, project_id, name, version, location, layout,
          logical_bytes, allocated_bytes, content_fingerprint_sha256
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(instance_id) DO UPDATE SET
          session_id = excluded.session_id,
          logical_bytes = excluded.logical_bytes,
          allocated_bytes = excluded.allocated_bytes,
          content_fingerprint_sha256 = excluded.content_fingerprint_sha256;`,
      );
      for (const pkg of input.installedPackages) {
        insertPkg.run(
          pkg.instanceId,
          sessionId,
          pkg.projectId,
          pkg.name,
          pkg.version,
          pkg.location,
          pkg.layout,
          pkg.logicalBytes,
          pkg.allocatedBytes,
          pkg.contentFingerprintSha256,
        );
      }

      const insertRef = this.db.prepare(
        `INSERT INTO package_references (session_id, project_id, package_name, version_spec, section)
         VALUES (?, ?, ?, ?, ?);`,
      );
      for (const ref of input.declaredReferences) {
        insertRef.run(sessionId, ref.projectId, ref.packageName, ref.versionSpec, ref.section);
      }

      this.persistDuplicatesTx(sessionId, bundle.duplicates);

      const insertRec = this.db.prepare(
        `INSERT INTO recommendations (
          session_id, recommendation_id, category, title, opportunity_bytes,
          overlap_adjusted_bytes, confidence, risk
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?);`,
      );
      for (const rec of bundle.recommendations) {
        insertRec.run(
          sessionId,
          rec.id,
          rec.category,
          rec.title,
          rec.estimatedLogicalOpportunityBytes,
          rec.overlapAdjustedLogicalOpportunityBytes,
          rec.confidence,
          rec.risk,
        );
      }

      const insertDiag = this.db.prepare(
        `INSERT INTO scan_diagnostics (session_id, code, message, path, recoverable)
         VALUES (?, ?, ?, ?, ?);`,
      );
      for (const diag of bundle.diagnostics) {
        insertDiag.run(sessionId, diag.code, diag.message, diag.path, diag.recoverable ? 1 : 0);
      }

      this.db
        .prepare(
          `INSERT INTO storage_snapshots (
            snapshot_id, root_path, scope, created_at, mode, completeness, config_fingerprint,
            project_count, package_count, logical_dependency_bytes, logical_cache_bytes,
            logical_build_bytes, unique_identity_bytes, allocated_bytes, duplicate_logical_bytes,
            project_totals_json
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
        )
        .run(
          snapshot.snapshotId,
          snapshot.rootPath,
          snapshot.scope,
          snapshot.createdAt,
          snapshot.mode,
          snapshot.completeness,
          snapshot.configFingerprint,
          snapshot.projectCount,
          snapshot.packageCount,
          snapshot.logicalDependencyBytes,
          snapshot.logicalCacheBytes,
          snapshot.logicalBuildBytes,
          snapshot.uniqueIdentityBytes,
          snapshot.allocatedBytes,
          snapshot.duplicateLogicalBytes,
          JSON.stringify(projectTotals),
        );

      this.db.exec("COMMIT;");
    } catch (error) {
      this.db.exec("ROLLBACK;");
      throw error;
    }

    if (input.newlyHashedFiles && input.newlyHashedFiles.length > 0) {
      upsertContentHashes(this.db, input.newlyHashedFiles);
    }

    pruneRetainedSessions(this.db, { maxObservationSessions: 5 });
    await this.db.flush();
    return snapshot;
  }

  private persistDuplicatesTx(sessionId: string, duplicates: DuplicateFilesReport): void {
    const insertGroup = this.db.prepare(
      `INSERT INTO duplicate_groups (
        session_id, group_id, logical_bytes, distinct_identity_count,
        observed_path_count, verification_level, sha256
      ) VALUES (?, ?, ?, ?, ?, ?, ?);`,
    );
    const insertMember = this.db.prepare(
      `INSERT INTO duplicate_members (
        session_id, group_id, path, identity_key, project_id, category
      ) VALUES (?, ?, ?, ?, ?, ?);`,
    );

    for (const grp of duplicates.groups) {
      insertGroup.run(
        sessionId,
        grp.groupId,
        grp.logicalBytes,
        grp.distinctIdentityCount,
        grp.observedPathCount,
        grp.verificationLevel,
        grp.sha256,
      );
      for (const m of grp.members) {
        insertMember.run(sessionId, grp.groupId, m.path, m.identityKey, m.projectId, m.category);
      }
    }
  }

  listSnapshots(rootPath?: string, limit = 25): StorageSnapshot[] {
    const clamped = Math.max(1, Math.min(200, limit));
    const rows = this.db
      .prepare(`SELECT * FROM storage_snapshots ORDER BY created_at DESC LIMIT ?;`)
      .all<Record<string, unknown>>(rootPath ? 1000 : clamped);

    const targetKey = rootPath ? normalizePathKey(path.resolve(rootPath)) : null;
    const filtered = targetKey
      ? rows
          .filter((row) => normalizePathKey(String(row["root_path"])) === targetKey)
          .slice(0, clamped)
      : rows;

    return filtered.map((row) => ({
      snapshotId: String(row["snapshot_id"]),
      rootPath: String(row["root_path"]),
      scope: String(row["scope"]),
      createdAt: String(row["created_at"]),
      mode: String(row["mode"]) as StorageSnapshot["mode"],
      completeness: String(row["completeness"]) as StorageSnapshot["completeness"],
      configFingerprint: String(row["config_fingerprint"]),
      projectCount: Number(row["project_count"] ?? 0),
      packageCount: Number(row["package_count"] ?? 0),
      logicalDependencyBytes: String(row["logical_dependency_bytes"] ?? "0"),
      logicalCacheBytes: String(row["logical_cache_bytes"] ?? "0"),
      logicalBuildBytes: String(row["logical_build_bytes"] ?? "0"),
      uniqueIdentityBytes: String(row["unique_identity_bytes"] ?? "0"),
      allocatedBytes: row["allocated_bytes"] !== null ? String(row["allocated_bytes"]) : null,
      duplicateLogicalBytes: String(row["duplicate_logical_bytes"] ?? "0"),
    }));
  }

  compareSnapshots(baselineId: string, targetId: string): SnapshotComparison {
    const load = (
      id: string,
    ): { snapshot: StorageSnapshot; projects: SnapshotProjectTotal[] } | null => {
      const row = this.db
        .prepare("SELECT * FROM storage_snapshots WHERE snapshot_id = ?;")
        .get<Record<string, unknown>>(id);
      if (!row) return null;
      let projects: SnapshotProjectTotal[] = [];
      try {
        projects = JSON.parse(String(row["project_totals_json"] ?? "[]")) as SnapshotProjectTotal[];
      } catch {
        projects = [];
      }
      return {
        snapshot: {
          snapshotId: String(row["snapshot_id"]),
          rootPath: String(row["root_path"]),
          scope: String(row["scope"]),
          createdAt: String(row["created_at"]),
          mode: String(row["mode"]) as StorageSnapshot["mode"],
          completeness: String(row["completeness"]) as StorageSnapshot["completeness"],
          configFingerprint: String(row["config_fingerprint"]),
          projectCount: Number(row["project_count"] ?? 0),
          packageCount: Number(row["package_count"] ?? 0),
          logicalDependencyBytes: String(row["logical_dependency_bytes"] ?? "0"),
          logicalCacheBytes: String(row["logical_cache_bytes"] ?? "0"),
          logicalBuildBytes: String(row["logical_build_bytes"] ?? "0"),
          uniqueIdentityBytes: String(row["unique_identity_bytes"] ?? "0"),
          allocatedBytes: row["allocated_bytes"] !== null ? String(row["allocated_bytes"]) : null,
          duplicateLogicalBytes: String(row["duplicate_logical_bytes"] ?? "0"),
        },
        projects,
      };
    };

    const baseline = load(baselineId);
    const target = load(targetId);
    if (!baseline || !target) {
      throw new OrbitError({
        code: "INVALID_ARGUMENT" satisfies OrbitErrorCode,
        message: `Snapshot not found: ${!baseline ? baselineId : targetId}`,
        operation: "index-compare",
      });
    }
    return compareStorageSnapshots(
      baseline.snapshot,
      target.snapshot,
      baseline.projects,
      target.projects,
    );
  }

  async getHealth(): Promise<IndexHealthStatus> {
    let dbBytes = 0;
    let exists = this.databasePath === ":memory:";
    if (this.databasePath !== ":memory:") {
      try {
        const st = await fs.stat(this.databasePath);
        dbBytes = st.size;
        exists = true;
      } catch {
        exists = false;
      }
    }

    let healthy = false;
    let message = "Index check failed";
    try {
      const check = this.db
        .prepare("PRAGMA integrity_check(1);")
        .get<{ integrity_check?: string }>();
      healthy = (check?.integrity_check ?? "").toLowerCase() === "ok";
      message = healthy
        ? `Healthy (${this.db.driver}, schema v${this.schemaVersion})`
        : `Integrity check returned: ${check?.integrity_check ?? "unknown"}`;
    } catch (error) {
      message = `Integrity check error: ${(error as Error).message}`;
    }

    return {
      databasePath: this.databasePath,
      driver: this.db.driver,
      exists,
      healthy,
      schemaVersion: this.schemaVersion,
      walModeEnabled: this.db.walModeEnabled,
      databaseBytes: dbBytes,
      diagnosticMessage: message,
    };
  }

  async getStats(): Promise<IndexStats> {
    const countOf = (table: string, where = ""): number => {
      const row = this.db
        .prepare(`SELECT COUNT(*) AS cnt FROM ${table} ${where};`)
        .get<{ cnt: number }>();
      return Number(row?.cnt ?? 0);
    };

    const lastRow = this.db
      .prepare(
        "SELECT completed_at FROM scan_sessions WHERE status = 'completed' ORDER BY completed_at DESC LIMIT 1;",
      )
      .get<{ completed_at: string | null }>();

    let dbBytes = 0;
    if (this.databasePath !== ":memory:") {
      try {
        dbBytes = (await fs.stat(this.databasePath)).size;
      } catch {
        dbBytes = 0;
      }
    }

    return {
      databasePath: this.databasePath,
      driver: this.db.driver,
      schemaVersion: this.schemaVersion,
      databaseBytes: dbBytes,
      scanRootsCount: countOf("scan_roots"),
      scanSessionsCount: countOf("scan_sessions"),
      projectsCount: countOf("projects"),
      fileIdentitiesCount: countOf("file_identities"),
      contentHashesCount: countOf("content_hashes"),
      packageInstancesCount: countOf("package_instances"),
      storageSnapshotsCount: countOf("storage_snapshots"),
      lastSuccessfulScanAt: lastRow?.completed_at ?? null,
      incompleteScansCount: countOf("scan_sessions", "WHERE completeness != 'complete'"),
    };
  }

  async close(): Promise<void> {
    await this.db.close();
  }

  async flush(): Promise<void> {
    await this.db.flush();
  }
}

export {
  buildContentHashCacheKey,
  CURRENT_INDEX_SCHEMA_VERSION,
  compareStorageSnapshots,
  parseBigIntBytes,
};
