import type { BigIntStats, Dirent } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { ORBIT_STORAGE_TARGETS, SENSITIVE_FILENAME_PATTERNS } from "@orbit/config";
import type { Project } from "@orbit/types";

export interface DuplicateCandidateFile {
  path: string;
  size: bigint;
  volumeId: string;
  fileId: string | null;
  identityKey: string | null;
  reportedNlink: number;
  mtimeMs: number;
  ctimeMs: number;
  projectId: string;
  projectName: string;
  category: string;
  packageName: string | null;
}

export interface CandidateDiscoveryOptions {
  minFileBytes?: bigint;
  includeCategories?: ReadonlyArray<"dependencies" | "cache" | "build">;
  includeSourceFiles?: boolean;
  signal?: AbortSignal;
}

export interface CandidateDiscoveryResult {
  candidatesEnumerated: number;
  zeroLengthSkipped: number;
  hardLinkedIdentitiesDeduplicated: number;
  belowMinSizeSkipped: number;
  /** Map from logical size (stringified bigint) to unique-identity candidate files. */
  sizeGroups: Map<string, DuplicateCandidateFile[]>;
  warnings: string[];
}

function isSensitiveFilename(name: string): boolean {
  return SENSITIVE_FILENAME_PATTERNS.some((pattern) => pattern.test(name));
}

function extractPackageNameFromPath(filePath: string): string | null {
  const normalized = filePath.replace(/\\/g, "/");
  const idx = normalized.lastIndexOf("/node_modules/");
  if (idx === -1) {
    return null;
  }
  const rest = normalized.slice(idx + "/node_modules/".length);
  if (!rest || rest.startsWith(".")) {
    return null;
  }
  const parts = rest.split("/");
  if (parts[0]?.startsWith("@") && parts[1]) {
    return `${parts[0]}/${parts[1]}`;
  }
  return parts[0] ?? null;
}

export async function discoverDuplicateCandidates(
  projects: readonly Project[],
  options: CandidateDiscoveryOptions = {},
): Promise<CandidateDiscoveryResult> {
  const minBytes = options.minFileBytes ?? 1n;
  const allowedCategories = new Set(
    options.includeCategories ?? ["dependencies", "cache", "build"],
  );
  const targetNames = new Set(
    ORBIT_STORAGE_TARGETS.filter((t) => allowedCategories.has(t.category)).map((t) => t.name),
  );

  let candidatesEnumerated = 0;
  let zeroLengthSkipped = 0;
  let belowMinSizeSkipped = 0;
  let hardLinkedIdentitiesDeduplicated = 0;
  const warnings: string[] = [];

  const seenIdentities = new Set<string>();
  const seenPaths = new Set<string>();
  const bySize = new Map<string, DuplicateCandidateFile[]>();

  for (const project of projects) {
    if (options.signal?.aborted) break;

    const dirsToScan: Array<{ dirPath: string; category: string }> = [];
    for (const target of ORBIT_STORAGE_TARGETS) {
      if (targetNames.has(target.name)) {
        dirsToScan.push({
          dirPath: path.join(project.path, target.name),
          category: target.category,
        });
      }
    }

    if (options.includeSourceFiles) {
      dirsToScan.push({ dirPath: path.join(project.path, "src"), category: "source" });
    }

    for (const target of dirsToScan) {
      if (options.signal?.aborted) break;

      let rootStat: BigIntStats;
      try {
        rootStat = await fs.lstat(target.dirPath, { bigint: true });
        if (rootStat.isSymbolicLink() || !rootStat.isDirectory()) {
          continue;
        }
      } catch {
        continue;
      }

      const queue: string[] = [target.dirPath];
      while (queue.length > 0) {
        if (options.signal?.aborted) break;
        const current = queue.pop();
        if (!current) continue;

        let entries: Dirent[];
        try {
          entries = await fs.readdir(current, { withFileTypes: true });
        } catch (err) {
          warnings.push(`Skipped unreadable directory ${current}: ${(err as Error).message}`);
          continue;
        }

        for (const entry of entries) {
          if (options.signal?.aborted) break;
          if (isSensitiveFilename(entry.name)) continue;
          if (entry.isSymbolicLink()) continue;

          const fullPath = path.join(current, entry.name);
          const normKey = process.platform === "win32" ? fullPath.toLowerCase() : fullPath;
          if (seenPaths.has(normKey)) continue;
          seenPaths.add(normKey);

          let st: BigIntStats;
          try {
            st = await fs.lstat(fullPath, { bigint: true });
          } catch {
            continue;
          }

          if (st.isSymbolicLink()) continue;
          if (st.isDirectory()) {
            queue.push(fullPath);
            continue;
          }
          if (!st.isFile()) continue;

          candidatesEnumerated += 1;
          if (st.size === 0n) {
            zeroLengthSkipped += 1;
            continue;
          }
          if (st.size < minBytes) {
            belowMinSizeSkipped += 1;
            continue;
          }

          const volumeId = st.dev.toString(10);
          const fileId = st.ino > 0n ? st.ino.toString(10) : null;
          const identityKey = fileId ? `${volumeId}:${fileId}` : null;

          // Stage 2: Remove repeated observations of the same hard-linked file identity
          if (identityKey) {
            if (seenIdentities.has(identityKey)) {
              hardLinkedIdentitiesDeduplicated += 1;
              continue;
            }
            seenIdentities.add(identityKey);
          }

          const candidate: DuplicateCandidateFile = {
            path: fullPath,
            size: st.size,
            volumeId,
            fileId,
            identityKey,
            reportedNlink: Number(st.nlink > 0n ? st.nlink : 1n),
            mtimeMs: Number(st.mtimeMs),
            ctimeMs: Number(st.ctimeMs),
            projectId: project.id,
            projectName: project.name,
            category: target.category,
            packageName: extractPackageNameFromPath(fullPath),
          };

          const sizeKey = st.size.toString(10);
          const bucket = bySize.get(sizeKey);
          if (bucket) {
            bucket.push(candidate);
          } else {
            bySize.set(sizeKey, [candidate]);
          }
        }
      }
    }
  }

  // Stage 3: Keep only groups with at least 2 distinct-identity candidates
  const sizeGroups = new Map<string, DuplicateCandidateFile[]>();
  for (const [sizeKey, items] of bySize.entries()) {
    if (items.length >= 2) {
      sizeGroups.set(sizeKey, items);
    }
  }

  return {
    candidatesEnumerated,
    zeroLengthSkipped,
    hardLinkedIdentitiesDeduplicated,
    belowMinSizeSkipped,
    sizeGroups,
    warnings,
  };
}
