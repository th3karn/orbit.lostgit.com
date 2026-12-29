import fs from "node:fs/promises";
import path from "node:path";
import type { Database as SqlJsDatabase } from "sql.js";
import { OrbitError } from "@orbit/types";

export type SqlValue = string | number | bigint | null;

export interface SqlStatement {
  run(...params: SqlValue[]): void;
  get<T extends Record<string, unknown>>(...params: SqlValue[]): T | undefined;
  all<T extends Record<string, unknown>>(...params: SqlValue[]): T[];
}

export interface SqlDatabaseHandle {
  readonly driver: "node:sqlite" | "sql.js";
  readonly walModeEnabled: boolean;
  exec(sql: string): void;
  prepare(sql: string): SqlStatement;
  flush(): Promise<void>;
  close(): Promise<void>;
}

interface NodeSqlitePrepared {
  run(...params: SqlValue[]): unknown;
  get(...params: SqlValue[]): Record<string, unknown> | undefined;
  all(...params: SqlValue[]): Array<Record<string, unknown>>;
}

interface NodeSqliteDb {
  exec(sql: string): void;
  prepare(sql: string): NodeSqlitePrepared;
  close(): void;
}

class NodeSqliteAdapter implements SqlDatabaseHandle {
  readonly driver = "node:sqlite" as const;
  readonly walModeEnabled: boolean;
  private readonly db: NodeSqliteDb;
  private closed = false;

  constructor(db: NodeSqliteDb, walModeEnabled: boolean) {
    this.db = db;
    this.walModeEnabled = walModeEnabled;
  }

  exec(sql: string): void {
    this.db.exec(sql);
  }

  prepare(sql: string): SqlStatement {
    const stmt = this.db.prepare(sql);
    return {
      run: (...params: SqlValue[]) => {
        stmt.run(...params);
      },
      get: <T extends Record<string, unknown>>(...params: SqlValue[]) => {
        return stmt.get(...params) as T | undefined;
      },
      all: <T extends Record<string, unknown>>(...params: SqlValue[]) => {
        return stmt.all(...params) as T[];
      },
    };
  }

  async flush(): Promise<void> {
    // node:sqlite writes directly to disk
  }

  async close(): Promise<void> {
    if (!this.closed) {
      this.closed = true;
      this.db.close();
    }
  }
}

class SqlJsAdapter implements SqlDatabaseHandle {
  readonly driver = "sql.js" as const;
  readonly walModeEnabled = false;
  private readonly db: SqlJsDatabase;
  private readonly filePath: string;
  private closed = false;

  constructor(db: SqlJsDatabase, filePath: string) {
    this.db = db;
    this.filePath = filePath;
  }

  exec(sql: string): void {
    this.db.exec(sql);
  }

  prepare(sql: string): SqlStatement {
    const db = this.db;
    const toBind = (params: SqlValue[]): Array<string | number | null | Uint8Array> =>
      params.map((p) => (typeof p === "bigint" ? p.toString(10) : p));

    return {
      run: (...params: SqlValue[]) => {
        const stmt = db.prepare(sql);
        try {
          stmt.bind(toBind(params));
          stmt.step();
        } finally {
          stmt.free();
        }
      },
      get: <T extends Record<string, unknown>>(...params: SqlValue[]) => {
        const stmt = db.prepare(sql);
        try {
          stmt.bind(toBind(params));
          if (!stmt.step()) return undefined;
          return stmt.getAsObject() as T;
        } finally {
          stmt.free();
        }
      },
      all: <T extends Record<string, unknown>>(...params: SqlValue[]) => {
        const stmt = db.prepare(sql);
        const rows: T[] = [];
        try {
          stmt.bind(toBind(params));
          while (stmt.step()) {
            rows.push(stmt.getAsObject() as T);
          }
          return rows;
        } finally {
          stmt.free();
        }
      },
    };
  }

  async flush(): Promise<void> {
    if (this.closed || this.filePath === ":memory:") return;
    const data = this.db.export();
    const tmpPath = `${this.filePath}.${process.pid}.${Date.now()}.tmp`;
    await fs.writeFile(tmpPath, data);
    await fs.rename(tmpPath, this.filePath);
  }

  async close(): Promise<void> {
    if (this.closed) return;
    try {
      await this.flush();
    } finally {
      this.closed = true;
      this.db.close();
    }
  }
}

async function tryOpenNodeSqlite(dbPath: string): Promise<SqlDatabaseHandle | null> {
  try {
    // Dynamically probe Node.js built-in sqlite (available in Node 22.5+, 24+, 26+) without
    // requiring native C++ compilation or MSVC link.exe on Windows.
    const modName = "node:sqlite";
    const sqliteMod = (await import(/* @vite-ignore */ modName)) as unknown as {
      DatabaseSync?: new (location: string) => NodeSqliteDb;
    };
    if (typeof sqliteMod?.DatabaseSync !== "function") {
      return null;
    }

    const db = new sqliteMod.DatabaseSync(dbPath);
    db.exec("PRAGMA busy_timeout = 5000;");
    db.exec("PRAGMA foreign_keys = ON;");

    let walEnabled = false;
    if (dbPath !== ":memory:") {
      try {
        const row = db.prepare("PRAGMA journal_mode = WAL;").get() as
          { journal_mode?: unknown } | undefined;
        walEnabled = String(row?.journal_mode ?? "").toLowerCase() === "wal";
        if (walEnabled) {
          db.exec("PRAGMA synchronous = NORMAL;");
        }
      } catch {
        walEnabled = false;
      }
    }

    return new NodeSqliteAdapter(db, walEnabled);
  } catch (error) {
    const err = error as NodeJS.ErrnoException;
    if (err?.code === "ERR_UNKNOWN_BUILTIN_MODULE" || err?.code === "MODULE_NOT_FOUND") {
      return null;
    }
    throw error;
  }
}

async function openSqlJsFallback(dbPath: string): Promise<SqlDatabaseHandle> {
  const initSqlJs = (await import("sql.js")).default;
  const SQL = await initSqlJs();
  let initialBytes: Uint8Array | undefined;
  if (dbPath !== ":memory:") {
    try {
      const buf = await fs.readFile(dbPath);
      initialBytes = new Uint8Array(buf);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code !== "ENOENT") {
        throw error;
      }
    }
  }
  const db = initialBytes ? new SQL.Database(initialBytes) : new SQL.Database();
  db.exec("PRAGMA foreign_keys = ON;");
  return new SqlJsAdapter(db, dbPath);
}

/**
 * Opens a SQLite index handle using Node's built-in `node:sqlite` first and falling back to
 * WebAssembly `sql.js` if `node:sqlite` is unavailable. Rejects corrupted databases loudly
 * instead of silently deleting user index history.
 */
export async function openSqliteDatabase(
  dbPath: string,
  options: { preferredDriver?: "node:sqlite" | "sql.js" } = {},
): Promise<SqlDatabaseHandle> {
  if (dbPath !== ":memory:") {
    const parent = path.dirname(dbPath);
    await fs.mkdir(parent, { recursive: true });

    // Refuse symlink destination to avoid arbitrary file writes
    try {
      const st = await fs.lstat(dbPath);
      if (st.isSymbolicLink()) {
        throw new OrbitError({
          code: "INVALID_CONFIGURATION",
          message: `Refusing to open SQLite index at symbolic link path: ${dbPath}`,
          operation: "index-open",
          safeContext: { dbPath },
        });
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        throw error;
      }
    }
  }

  let handle: SqlDatabaseHandle | null = null;
  if (options.preferredDriver !== "sql.js") {
    try {
      handle = await tryOpenNodeSqlite(dbPath);
    } catch (error) {
      throw new OrbitError({
        code: "FILESYSTEM_ERROR",
        message: `Failed to open SQLite index at "${dbPath}": ${(error as Error).message}. Run "orbit index rebuild" if the database file is corrupted.`,
        operation: "index-open",
        safeContext: { dbPath },
        cause: error,
      });
    }
  }

  if (!handle) {
    try {
      handle = await openSqlJsFallback(dbPath);
    } catch (error) {
      throw new OrbitError({
        code: "FILESYSTEM_ERROR",
        message: `Failed to initialize SQLite fallback at "${dbPath}": ${(error as Error).message}`,
        operation: "index-open",
        safeContext: { dbPath },
        cause: error,
      });
    }
  }

  try {
    const integrity = handle
      .prepare("PRAGMA integrity_check(1);")
      .get<{ integrity_check?: string }>();
    const verdict = integrity?.integrity_check ?? "unknown";
    if (verdict.toLowerCase() !== "ok") {
      await handle.close();
      throw new OrbitError({
        code: "FILESYSTEM_ERROR",
        message: `SQLite index integrity check failed (${verdict}) at "${dbPath}". Existing database was preserved; run "orbit index rebuild" to create a clean index.`,
        operation: "index-integrity",
        safeContext: { dbPath, verdict },
      });
    }
  } catch (error) {
    await handle.close().catch(() => undefined);
    if (error instanceof OrbitError) {
      throw error;
    }
    throw new OrbitError({
      code: "FILESYSTEM_ERROR",
      message: `SQLite database at "${dbPath}" is corrupted or unreadable: ${(error as Error).message}. Run "orbit index rebuild" to replace it cleanly.`,
      operation: "index-integrity",
      safeContext: { dbPath },
      cause: error,
    });
  }

  return handle;
}
