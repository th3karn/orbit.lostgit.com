import type { Dirent } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import {
  ORBIT_PHASE4_SCHEMA_VERSION,
  type DependencyBackend,
  type DependencySharingReport,
  type SharingState,
} from "@orbit/types";
import { comparePathVolumes } from "../capabilities/filesystem.js";

/**
 * Measures real hard-link file identity sharing across one or more project `node_modules`
 * directories without following symlinks/junctions or mutating any file.
 * Never infers physical sharing solely from package versions or content hashes.
 */
export async function measureDependencySharing(params: {
  projectId: string | null;
  scopePath: string;
  projectDirs: readonly string[];
  backend: DependencyBackend;
  storePath: string | null;
  maxFiles?: number | undefined;
}): Promise<DependencySharingReport> {
  const maxFiles = params.maxFiles ?? 100_000;
  let totalLogical = 0n;
  let uniqueLogical = 0n;
  let sharedLogical = 0n;
  let distinctLogical = 0n;
  let totalFileCount = 0;
  let sharedFileCount = 0;
  let distinctFileCount = 0;
  let externalLinkCount = 0;
  let truncated = false;

  const seenCount = new Map<string, number>();
  const fileSizes = new Map<string, bigint>();
  const fileNlinks = new Map<string, bigint>();
  const identityProjects = new Map<string, Set<string>>();
  let unknownIdentityFileCount = 0;

  const limitations: string[] = [];

  for (const projDir of params.projectDirs) {
    const nmDir = path.join(projDir, "node_modules");
    const stack: string[] = [nmDir];

    while (stack.length > 0) {
      const current = stack.pop();
      if (!current) continue;
      let entries: Dirent[];
      try {
        entries = await fs.readdir(current, { withFileTypes: true });
      } catch {
        continue;
      }

      for (const entry of entries) {
        if (totalFileCount >= maxFiles) {
          truncated = true;
          break;
        }
        const full = path.join(current, entry.name);
        let st;
        try {
          // Use bigint stats so 64-bit NTFS/APFS inode numbers never lose precision above 2^53 - 1.
          st = await fs.lstat(full, { bigint: true });
        } catch {
          continue;
        }
        if (st.isSymbolicLink()) continue;
        if (st.isDirectory()) {
          stack.push(full);
          continue;
        }
        if (st.isFile()) {
          totalFileCount += 1;
          const sz = st.size;
          totalLogical += sz;
          if (st.ino <= 0n) {
            unknownIdentityFileCount += 1;
            continue;
          }
          const idKey = `${st.dev.toString(10)}:${st.ino.toString(10)}`;
          const prevCount = seenCount.get(idKey) ?? 0;
          seenCount.set(idKey, prevCount + 1);
          fileSizes.set(idKey, sz);
          const prevNlink = fileNlinks.get(idKey) ?? 0n;
          fileNlinks.set(idKey, st.nlink > prevNlink ? st.nlink : prevNlink);
          let projs = identityProjects.get(idKey);
          if (!projs) {
            projs = new Set();
            identityProjects.set(idKey, projs);
          }
          projs.add(projDir);
        }
      }
      if (truncated) break;
    }
    if (truncated) break;
  }

  let observedMultiProjectSharing = false;
  for (const [idKey, size] of fileSizes.entries()) {
    uniqueLogical += size;
    const obsCount = seenCount.get(idKey) ?? 1;
    const nlink = fileNlinks.get(idKey) ?? 1n;
    const projSet = identityProjects.get(idKey);

    if (projSet && projSet.size > 1) {
      observedMultiProjectSharing = true;
    }

    if (nlink > 1n || obsCount > 1) {
      sharedFileCount += obsCount;
      sharedLogical += size;
      if (nlink > BigInt(obsCount)) {
        externalLinkCount += 1;
      }
    } else {
      distinctFileCount += obsCount;
      distinctLogical += size;
    }
  }

  if (unknownIdentityFileCount > 0) {
    limitations.push(
      `${unknownIdentityFileCount} file(s) returned inode 0 (unavailable identity); excluded from hard-link sharing claims.`,
    );
  }

  let sameVolumeStore: boolean | null = null;
  if (params.storePath && params.projectDirs[0]) {
    const volCmp = await comparePathVolumes(params.projectDirs[0], params.storePath);
    sameVolumeStore = volCmp.sameVolume;
    if (!sameVolumeStore) {
      limitations.push(
        `Project (${params.projectDirs[0]}) and store (${params.storePath}) reside on different volumes; hard-link sharing cannot occur across volumes.`,
      );
    }
  }

  if (truncated) {
    limitations.push(`Sharing measurement capped at ${maxFiles} files.`);
  }
  limitations.push(
    "Hard-link identity sharing (`nlink > 1`) is measured via Node.js lstat `(dev, ino)`. Copy-on-write clones (such as macOS APFS `clonefile` when `package-import-method=auto`) use distinct inodes and cannot be distinguished from copies portably without OS-specific extent APIs.",
  );

  let sharingState: SharingState;
  if (totalFileCount === 0 || (sharedFileCount === 0 && distinctFileCount === 0)) {
    sharingState = "SHARING_UNKNOWN";
  } else if (sharedFileCount > 0) {
    sharingState = "SHARED_FILE_IDENTITY_CONFIRMED";
  } else if (sameVolumeStore === false) {
    sharingState = "COPY_FALLBACK";
  } else {
    sharingState = "DISTINCT_FILE_IDENTITIES";
  }

  return {
    schemaVersion: ORBIT_PHASE4_SCHEMA_VERSION,
    projectId: params.projectId,
    scopePath: params.scopePath,
    backend: params.backend,
    storePath: params.storePath,
    sameVolumeStore,
    totalLogicalBytes: totalLogical.toString(10),
    uniqueIdentityBytes: uniqueLogical.toString(10),
    allocatedBytes: null,
    sharedIdentityLogicalBytes: sharedLogical.toString(10),
    distinctCopyLogicalBytes: distinctLogical.toString(10),
    duplicateContentLogicalBytes: null,
    totalFileCount,
    sharedFileCount,
    distinctFileCount,
    externalLinkCount,
    sharingState,
    observedMultiProjectSharing,
    limitations,
    measuredAt: new Date().toISOString(),
  };
}
