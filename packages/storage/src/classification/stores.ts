import fs from "node:fs/promises";
import path from "node:path";
import type { PackageStoreInfo, PackageStoreType } from "@orbit/types";

interface StoreRule {
  storeType: PackageStoreType;
  category: PackageStoreInfo["category"];
  matches: (dirPath: string, baseName: string) => boolean;
  notes: string;
}

const STORE_RULES: readonly StoreRule[] = [
  {
    storeType: "pnpm-virtual-store",
    category: "virtual-store",
    matches: (p, base) => base === ".pnpm" && p.includes("node_modules"),
    notes: "pnpm virtual store hard-linking into global content-addressable store",
  },
  {
    storeType: "pnpm-cas-store",
    category: "shared-store",
    matches: (p, base) =>
      base === ".pnpm-store" ||
      (/[/\\]pnpm[/\\]store([/\\]v\d+)?$/i.test(p) && !p.includes("node_modules")),
    notes: "pnpm content-addressable package store",
  },
  {
    storeType: "npm-cache",
    category: "download-cache",
    matches: (p, base) => base === "_cacache" || /[/\\]npm-cache$/i.test(p),
    notes: "npm download and content cache",
  },
  {
    storeType: "yarn-offline-cache",
    category: "download-cache",
    matches: (_p, base) => base === "yarn-offline-mirror" || base === "offline-cache",
    notes: "Yarn offline tarball mirror",
  },
  {
    storeType: "yarn-cache",
    category: "download-cache",
    matches: (p, base) =>
      (base === "cache" && /[/\\]\.yarn$/i.test(path.dirname(p))) || /[/\\]Yarn[/\\]Cache/i.test(p),
    notes: "Yarn package download cache",
  },
  {
    storeType: "bun-cache",
    category: "download-cache",
    matches: (p) => /[/\\]\.bun[/\\]install[/\\]cache$/i.test(p),
    notes: "Bun package installation cache",
  },
];

export function recognizePackageStorePath(
  dirPath: string,
): { storeType: PackageStoreType; category: PackageStoreInfo["category"]; notes: string } | null {
  const baseName = path.basename(dirPath);
  for (const rule of STORE_RULES) {
    if (rule.matches(dirPath, baseName)) {
      return {
        storeType: rule.storeType,
        category: rule.category,
        notes: rule.notes,
      };
    }
  }
  return null;
}

/**
 * Inspects an explicitly requested package manager store or cache directory read-only.
 * Never modifies caches or executes package manager pruning commands.
 */
export async function inspectPackageStoreDirectory(
  storePath: string,
  signal?: AbortSignal,
): Promise<PackageStoreInfo | null> {
  const recognized = recognizePackageStorePath(storePath);
  if (!recognized) {
    return null;
  }

  let stat;
  try {
    stat = await fs.lstat(storePath);
    if (stat.isSymbolicLink() || !stat.isDirectory()) {
      return null;
    }
  } catch {
    return null;
  }

  let logicalBytes = 0n;
  let fileCount = 0;
  let hardLinkedFileCount = 0;
  const queue: string[] = [storePath];

  while (queue.length > 0) {
    if (signal?.aborted) {
      break;
    }
    const current = queue.pop();
    if (!current) continue;

    let entries;
    try {
      entries = await fs.readdir(current, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const entry of entries) {
      if (signal?.aborted) break;
      if (entry.isSymbolicLink()) continue;

      const full = path.join(current, entry.name);
      let st;
      try {
        st = await fs.lstat(full, { bigint: true });
      } catch {
        continue;
      }

      if (st.isSymbolicLink()) continue;
      if (st.isDirectory()) {
        queue.push(full);
      } else if (st.isFile()) {
        fileCount += 1;
        logicalBytes += st.size;
        if (st.nlink > 1n) {
          hardLinkedFileCount += 1;
        }
      }
    }
  }

  return {
    storeType: recognized.storeType,
    path: storePath,
    category: recognized.category,
    logicalBytes: logicalBytes.toString(10),
    fileCount,
    hardLinkedFileCount,
    notes: recognized.notes,
  };
}
