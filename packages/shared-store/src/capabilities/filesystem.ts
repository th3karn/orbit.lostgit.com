import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { probeVolumeFreeSpace, readFilesystemIdentity } from "@orbit/storage";
import type { PackageImportMethod, StoreVolume } from "@orbit/types";

/**
 * Detects filesystem capabilities relevant to shared dependency storage.
 * When `probeBaseDir` is provided (always an Orbit-owned disposable location, NEVER inside
 * discovered user projects), creates and removes two tiny probe files to test real hard-link,
 * symlink, and junction support on that volume.
 */
export async function detectVolumeCapabilities(params: {
  targetPath: string;
  probeBaseDir?: string | undefined;
  allowMutationProbe?: boolean | undefined;
}): Promise<StoreVolume> {
  const resolved = path.resolve(params.targetPath);
  const mountRoot = path.parse(resolved).root || resolved;
  const limitations: string[] = [];

  const idInfo = await readFilesystemIdentity(resolved);
  const freeBytes = await probeVolumeFreeSpace(resolved);

  let supportsHardLinks: boolean | null = null;
  let supportsSymlinks: boolean | null = null;
  let supportsJunctions: boolean | null = null;

  const canProbe =
    params.allowMutationProbe !== false &&
    params.probeBaseDir !== undefined &&
    path.parse(path.resolve(params.probeBaseDir)).root.toLowerCase() === mountRoot.toLowerCase();

  if (canProbe && params.probeBaseDir) {
    let tempProbeDir: string | null = null;
    try {
      await fs.mkdir(params.probeBaseDir, { recursive: true });
      tempProbeDir = await fs.mkdtemp(path.join(params.probeBaseDir, "orbit-cap-"));
      const srcFile = path.join(tempProbeDir, "probe-a.bin");
      const hardLinkFile = path.join(tempProbeDir, "probe-hardlink.bin");
      const symTargetDir = path.join(tempProbeDir, "dir-target");
      const symLinkPath = path.join(tempProbeDir, "dir-symlink");
      const junctionPath = path.join(tempProbeDir, "dir-junction");

      await fs.writeFile(srcFile, "orbit-probe");
      await fs.mkdir(symTargetDir);

      try {
        await fs.link(srcFile, hardLinkFile);
        supportsHardLinks = true;
      } catch {
        supportsHardLinks = false;
        limitations.push(
          "Hard-link creation failed on this volume; copy or clone fallback expected.",
        );
      }

      try {
        await fs.symlink(symTargetDir, symLinkPath, "dir");
        supportsSymlinks = true;
      } catch {
        supportsSymlinks = false;
        limitations.push(
          "Symbolic link creation requires elevated privileges or Developer Mode on this host.",
        );
      }

      if (process.platform === "win32") {
        try {
          await fs.symlink(symTargetDir, junctionPath, "junction");
          supportsJunctions = true;
        } catch {
          supportsJunctions = false;
          limitations.push("Windows NTFS junction creation failed on this volume.");
        }
      } else {
        supportsJunctions = supportsSymlinks;
      }
    } catch (err) {
      limitations.push(`Capability probe skipped: ${(err as Error).message}`);
    } finally {
      if (tempProbeDir) {
        await fs.rm(tempProbeDir, { recursive: true, force: true }).catch(() => undefined);
      }
    }
  } else {
    limitations.push(
      "Mutation-based hard-link/symlink probe was skipped (read-only assessment mode or cross-volume probe root).",
    );
  }

  const supportsAllocationMeasurement = process.platform !== "win32";
  if (!supportsAllocationMeasurement) {
    limitations.push(
      "Physical disk block allocation is unavailable via Node.js stat on Windows; native Win32 probe planned for Phase 05.",
    );
  }

  const supportsCopyOnWrite: StoreVolume["supportsCopyOnWrite"] = "unknown";
  limitations.push(
    "Copy-on-write (reflink/clonefile) capability is not probed directly by portable Node.js APIs.",
  );

  const recommendedImportMethod: PackageImportMethod =
    supportsHardLinks === true ? "auto" : supportsHardLinks === false ? "copy" : "auto";

  return {
    volumeId: idInfo.volumeId,
    mountRoot,
    filesystemType: null,
    freeBytes: freeBytes !== null ? freeBytes.toString(10) : null,
    supportsHardLinks,
    supportsSymlinks,
    supportsJunctions,
    supportsCopyOnWrite,
    supportsAllocationMeasurement,
    supportsLongPaths: os.platform() === "win32" ? null : true,
    recommendedImportMethod,
    limitations,
  };
}

export async function comparePathVolumes(
  pathA: string,
  pathB: string,
): Promise<{ sameVolume: boolean; volumeA: string | null; volumeB: string | null }> {
  const [statA, statB] = await Promise.all([
    readFilesystemIdentity(path.resolve(pathA)),
    readFilesystemIdentity(path.resolve(pathB)),
  ]);
  if (statA.volumeId && statB.volumeId) {
    return {
      sameVolume: statA.volumeId === statB.volumeId,
      volumeA: statA.volumeId,
      volumeB: statB.volumeId,
    };
  }
  const rootA = path.parse(path.resolve(pathA)).root.toLowerCase();
  const rootB = path.parse(path.resolve(pathB)).root.toLowerCase();
  return {
    sameVolume: rootA === rootB,
    volumeA: statA.volumeId,
    volumeB: statB.volumeId,
  };
}
