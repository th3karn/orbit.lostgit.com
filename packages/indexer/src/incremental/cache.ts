import crypto from "node:crypto";
import type { SqlDatabaseHandle } from "../database/driver.js";

export interface CachedContentHashRecord {
  cacheKey: string;
  volumeId: string;
  fileId: string | null;
  path: string;
  logicalBytes: string;
  mtimeMs: string;
  ctimeMs: string | null;
  sha256: string;
  verifiedAt: string;
}

export function buildContentHashCacheKey(params: {
  volumeId: string;
  fileId: string | null;
  path: string;
}): string {
  const basis = params.fileId
    ? `id:${params.volumeId}:${params.fileId}`
    : `path:${params.volumeId}:${params.path}`;
  return crypto.createHash("sha256").update(basis).digest("hex").slice(0, 32);
}

/**
 * Retrieves a previously verified content hash only when volume, inode/file ID (if available),
 * logical byte length, and mtime_ms match exactly. Never relies on mtime alone without size + identity.
 */
export function lookupVerifiedContentHash(
  db: SqlDatabaseHandle,
  params: {
    volumeId: string;
    fileId: string | null;
    path: string;
    logicalBytes: bigint;
    mtimeMs: string;
  },
): string | null {
  const cacheKey = buildContentHashCacheKey({
    volumeId: params.volumeId,
    fileId: params.fileId,
    path: params.path,
  });

  const row = db
    .prepare(
      `SELECT sha256, logical_bytes, mtime_ms, file_id, path
       FROM content_hashes
       WHERE cache_key = ?;`,
    )
    .get<{
      sha256: string;
      logical_bytes: string;
      mtime_ms: string;
      file_id: string | null;
      path: string;
    }>(cacheKey);

  if (!row) return null;
  if (row.logical_bytes !== params.logicalBytes.toString(10)) return null;
  if (row.mtime_ms !== params.mtimeMs) return null;
  if (!params.fileId && row.path !== params.path) return null;

  return row.sha256;
}

export function upsertContentHashes(
  db: SqlDatabaseHandle,
  records: readonly CachedContentHashRecord[],
): void {
  if (records.length === 0) return;
  const stmt = db.prepare(`
    INSERT INTO content_hashes (
      cache_key, volume_id, file_id, path, logical_bytes, mtime_ms, ctime_ms, sha256, verified_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(cache_key) DO UPDATE SET
      path = excluded.path,
      logical_bytes = excluded.logical_bytes,
      mtime_ms = excluded.mtime_ms,
      ctime_ms = excluded.ctime_ms,
      sha256 = excluded.sha256,
      verified_at = excluded.verified_at;
  `);

  db.exec("BEGIN TRANSACTION;");
  try {
    for (const rec of records) {
      stmt.run(
        rec.cacheKey,
        rec.volumeId,
        rec.fileId,
        rec.path,
        rec.logicalBytes,
        rec.mtimeMs,
        rec.ctimeMs,
        rec.sha256,
        rec.verifiedAt,
      );
    }
    db.exec("COMMIT;");
  } catch (error) {
    db.exec("ROLLBACK;");
    throw error;
  }
}

export function pruneRetainedSessions(
  db: SqlDatabaseHandle,
  options: { maxObservationSessions?: number } = {},
): number {
  const keepCount = Math.max(1, options.maxObservationSessions ?? 5);
  const oldSessions = db
    .prepare(
      `SELECT session_id FROM scan_sessions
       WHERE status = 'completed'
       ORDER BY started_at DESC
       LIMIT -1 OFFSET ?;`,
    )
    .all<{ session_id: string }>(keepCount);

  if (oldSessions.length === 0) return 0;

  db.exec("BEGIN TRANSACTION;");
  try {
    const deleteObs = db.prepare("DELETE FROM file_observations WHERE session_id = ?;");
    for (const row of oldSessions) {
      deleteObs.run(row.session_id);
    }
    db.exec("COMMIT;");
    return oldSessions.length;
  } catch (error) {
    db.exec("ROLLBACK;");
    throw error;
  }
}
