import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  DEFAULT_SEARCH_EXCLUSIONS,
  MAX_EDITOR_FILE_BYTES,
  normalizeWorkspaceRelativePath,
} from "@orbit/studio-contracts";

export interface WorkspaceFileEntry {
  readonly path: string;
  readonly name: string;
  readonly kind: "file" | "directory";
  readonly sizeBytes: number;
  readonly revision: string | null;
}

export class WorkspaceFsError extends Error {
  readonly code:
    | "PERMISSION_DENIED"
    | "FILE_NOT_FOUND"
    | "FILE_ALREADY_EXISTS"
    | "FILE_CONFLICT"
    | "FILE_TOO_LARGE"
    | "VALIDATION_ERROR";

  constructor(code: WorkspaceFsError["code"], message: string) {
    super(message);
    this.name = "WorkspaceFsError";
    this.code = code;
  }
}

function sha256Short(content: Buffer | string): string {
  return crypto.createHash("sha256").update(content).digest("hex").slice(0, 24);
}

/**
 * Workspace-scoped safe filesystem service designed to run ONLY inside an isolated workspace runtime.
 * Never exposed directly to browser clients without authentication and tenant checks.
 */
export class WorkspaceFileService {
  private readonly rootRealPath: string;

  private constructor(rootRealPath: string) {
    this.rootRealPath = rootRealPath;
  }

  static async create(workspaceRoot: string): Promise<WorkspaceFileService> {
    const resolved = await fs.realpath(workspaceRoot);
    return new WorkspaceFileService(resolved);
  }

  private async resolveContainedPath(
    rawRelative: string,
    mustExist: boolean,
  ): Promise<{
    readonly rel: string;
    readonly abs: string;
  }> {
    const rel = normalizeWorkspaceRelativePath(rawRelative);
    if (!rel) {
      throw new WorkspaceFsError(
        "PERMISSION_DENIED",
        "Invalid or escaping workspace-relative path.",
      );
    }
    const candidate = path.resolve(this.rootRealPath, rel);
    const relativeBack = path.relative(this.rootRealPath, candidate);
    if (relativeBack.startsWith("..") || path.isAbsolute(relativeBack)) {
      throw new WorkspaceFsError("PERMISSION_DENIED", "Path escapes assigned workspace boundary.");
    }

    if (mustExist) {
      const stat = await fs.lstat(candidate).catch(() => null);
      if (!stat) {
        throw new WorkspaceFsError("FILE_NOT_FOUND", `File not found: ${rel}`);
      }
      if (stat.isSymbolicLink()) {
        throw new WorkspaceFsError(
          "PERMISSION_DENIED",
          "Symbolic links are rejected by workspace policy.",
        );
      }
      const real = await fs.realpath(candidate);
      const realBack = path.relative(this.rootRealPath, real);
      if (realBack.startsWith("..") || path.isAbsolute(realBack)) {
        throw new WorkspaceFsError(
          "PERMISSION_DENIED",
          "Resolved path escapes assigned workspace root.",
        );
      }
      return { rel, abs: real };
    }

    return { rel, abs: candidate };
  }

  async listDirectory(rawRelative = ""): Promise<WorkspaceFileEntry[]> {
    let dirAbs = this.rootRealPath;
    let prefix = "";
    if (rawRelative && rawRelative !== ".") {
      const resolved = await this.resolveContainedPath(rawRelative, true);
      dirAbs = resolved.abs;
      prefix = `${resolved.rel}/`;
    }

    const entries = await fs.readdir(dirAbs, { withFileTypes: true });
    const result: WorkspaceFileEntry[] = [];
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;
      const fullPath = path.join(dirAbs, entry.name);
      const relPath = `${prefix}${entry.name}`;
      if (entry.isDirectory()) {
        result.push({
          path: relPath,
          name: entry.name,
          kind: "directory",
          sizeBytes: 0,
          revision: null,
        });
      } else if (entry.isFile()) {
        const stat = await fs.stat(fullPath);
        result.push({
          path: relPath,
          name: entry.name,
          kind: "file",
          sizeBytes: stat.size,
          revision:
            stat.size <= MAX_EDITOR_FILE_BYTES ? sha256Short(await fs.readFile(fullPath)) : null,
        });
      }
    }
    return result.sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === "directory" ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
  }

  async readFile(rawRelative: string): Promise<{
    readonly path: string;
    readonly content: string;
    readonly revision: string;
    readonly sizeBytes: number;
  }> {
    const { rel, abs } = await this.resolveContainedPath(rawRelative, true);
    const stat = await fs.stat(abs);
    if (stat.size > MAX_EDITOR_FILE_BYTES) {
      throw new WorkspaceFsError(
        "FILE_TOO_LARGE",
        `File exceeds editor limit (${MAX_EDITOR_FILE_BYTES} bytes).`,
      );
    }
    const buf = await fs.readFile(abs);
    return {
      path: rel,
      content: buf.toString("utf8"),
      revision: sha256Short(buf),
      sizeBytes: buf.byteLength,
    };
  }

  async createFile(
    rawRelative: string,
    content: string,
  ): Promise<{ readonly path: string; readonly revision: string }> {
    const { rel, abs } = await this.resolveContainedPath(rawRelative, false);
    const exists = await fs
      .lstat(abs)
      .then(() => true)
      .catch(() => false);
    if (exists) {
      throw new WorkspaceFsError("FILE_ALREADY_EXISTS", `File already exists: ${rel}`);
    }
    await fs.mkdir(path.dirname(abs), { recursive: true });
    await fs.writeFile(abs, content, { encoding: "utf8", flag: "wx" });
    return { path: rel, revision: sha256Short(content) };
  }

  /**
   * Revision-aware atomic save: rejects stale overwrites with FILE_CONFLICT.
   */
  async saveFile(params: {
    readonly path: string;
    readonly content: string;
    readonly expectedRevision: string;
  }): Promise<{ readonly path: string; readonly revision: string; readonly sizeBytes: number }> {
    const buf = Buffer.from(params.content, "utf8");
    if (buf.byteLength > MAX_EDITOR_FILE_BYTES) {
      throw new WorkspaceFsError("FILE_TOO_LARGE", "Content exceeds maximum editable file size.");
    }
    const { rel, abs } = await this.resolveContainedPath(params.path, true);
    const current = await fs.readFile(abs);
    const currentRev = sha256Short(current);
    if (currentRev !== params.expectedRevision) {
      throw new WorkspaceFsError(
        "FILE_CONFLICT",
        `File revision mismatch (expected ${params.expectedRevision}, current ${currentRev}).`,
      );
    }

    const tmpPath = `${abs}.orbit-tmp-${crypto.randomUUID()}`;
    try {
      await fs.writeFile(tmpPath, buf);
      await fs.rename(tmpPath, abs);
    } catch (err) {
      await fs.rm(tmpPath, { force: true }).catch(() => undefined);
      throw err;
    }

    return { path: rel, revision: sha256Short(buf), sizeBytes: buf.byteLength };
  }

  async moveEntry(
    fromRaw: string,
    toRaw: string,
  ): Promise<{ readonly fromPath: string; readonly toPath: string }> {
    const from = await this.resolveContainedPath(fromRaw, true);
    const to = await this.resolveContainedPath(toRaw, false);
    if (to.rel === from.rel || to.rel.startsWith(`${from.rel}/`)) {
      throw new WorkspaceFsError(
        "VALIDATION_ERROR",
        "Cannot move a directory into itself or a descendant.",
      );
    }
    const exists = await fs
      .lstat(to.abs)
      .then(() => true)
      .catch(() => false);
    if (exists) {
      throw new WorkspaceFsError("FILE_ALREADY_EXISTS", `Destination already exists: ${to.rel}`);
    }
    await fs.mkdir(path.dirname(to.abs), { recursive: true });
    await fs.rename(from.abs, to.abs);
    return { fromPath: from.rel, toPath: to.rel };
  }

  async searchText(params: {
    readonly query: string;
    readonly caseSensitive?: boolean;
    readonly maxResults?: number;
  }): Promise<Array<{ readonly path: string; readonly line: number; readonly preview: string }>> {
    const maxResults = Math.min(Math.max(params.maxResults ?? 100, 1), 500);
    const needle = params.caseSensitive ? params.query : params.query.toLowerCase();
    const excludeSet = new Set<string>(DEFAULT_SEARCH_EXCLUSIONS);
    const matches: Array<{ path: string; line: number; preview: string }> = [];

    const walk = async (dirAbs: string, relPrefix: string): Promise<void> => {
      if (matches.length >= maxResults) return;
      const entries = await fs.readdir(dirAbs, { withFileTypes: true });
      for (const entry of entries) {
        if (matches.length >= maxResults) return;
        if (entry.isSymbolicLink()) continue;
        if (entry.isDirectory()) {
          if (excludeSet.has(entry.name)) continue;
          await walk(path.join(dirAbs, entry.name), `${relPrefix}${entry.name}/`);
        } else if (entry.isFile()) {
          const abs = path.join(dirAbs, entry.name);
          const stat = await fs.stat(abs);
          if (stat.size > 512 * 1024) continue; // skip oversized files during search
          const text = await fs.readFile(abs, "utf8");
          if (text.includes("\0")) continue; // skip binary
          const lines = text.split(/\r?\n/);
          for (let i = 0; i < lines.length; i++) {
            const line = lines[i] ?? "";
            const hay = params.caseSensitive ? line : line.toLowerCase();
            if (hay.includes(needle)) {
              matches.push({
                path: `${relPrefix}${entry.name}`,
                line: i + 1,
                preview: line.slice(0, 200),
              });
              if (matches.length >= maxResults) break;
            }
          }
        }
      }
    };

    await walk(this.rootRealPath, "");
    return matches;
  }
}

export function runWorkspaceAgentPreflight(): void {
  process.stdout.write(
    `Orbit Workspace Agent Preflight\n` +
      `  Mode            : Isolated runtime agent (never run directly on host control-plane)\n` +
      `  Status          : WAITING_FOR_ISOLATED_RUNTIME (Phase 10 Docker/gVisor unavailable)\n` +
      `  Host Shell      : DISABLED\n`,
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runWorkspaceAgentPreflight();
}
