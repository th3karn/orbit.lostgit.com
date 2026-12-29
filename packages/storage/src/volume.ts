import type { BigIntStats } from "node:fs";
import fs from "node:fs/promises";

export interface FilesystemPathIdentity {
  exists: boolean;
  volumeId: string | null;
  fileId: string | null;
  identityKey: string | null;
  isSymlink: boolean;
  isDirectory: boolean;
  isFile: boolean;
  nlink: bigint;
  logicalBytes: bigint;
}

/**
 * Inspects exact non-following `lstat` filesystem identity `(dev, ino)` for containment checks.
 */
export async function readFilesystemIdentity(targetPath: string): Promise<FilesystemPathIdentity> {
  try {
    const st: BigIntStats = await fs.lstat(targetPath, { bigint: true });
    const volumeId = st.dev.toString(10);
    const fileId = st.ino > 0n ? st.ino.toString(10) : null;
    return {
      exists: true,
      volumeId,
      fileId,
      identityKey: fileId ? `${volumeId}:${fileId}` : null,
      isSymlink: st.isSymbolicLink(),
      isDirectory: st.isDirectory(),
      isFile: st.isFile(),
      nlink: st.nlink,
      logicalBytes: st.size,
    };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return {
        exists: false,
        volumeId: null,
        fileId: null,
        identityKey: null,
        isSymlink: false,
        isDirectory: false,
        isFile: false,
        nlink: 0n,
        logicalBytes: 0n,
      };
    }
    throw error;
  }
}

/**
 * Samples available unprivileged filesystem free bytes via Node's `fs.statfs`.
 * Never claims sole causal attribution for volume free-space changes.
 */
export async function probeVolumeFreeSpace(targetPath: string): Promise<bigint | null> {
  try {
    const statfs = await fs.statfs(targetPath, { bigint: true });
    if (statfs.bsize > 0n && statfs.bavail >= 0n) {
      return statfs.bsize * statfs.bavail;
    }
    return null;
  } catch {
    return null;
  }
}
