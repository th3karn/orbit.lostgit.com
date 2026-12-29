import crypto from "node:crypto";
import type { BigIntStats, Dirent } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import type {
  DuplicatePackageGroup,
  DuplicatePackagesReport,
  InstalledPackageInstance,
  PackageInstallLayout,
  PackageVersionSpread,
  Project,
} from "@orbit/types";

const NATIVE_EXT_RE = /\.(node|dll|so|dylib)$/i;

interface PackageMeasurement {
  logicalBytes: bigint;
  uniqueObservedBytes: bigint;
  allocatedBytes: bigint | null;
  seenIdentityKeys: Set<string>;
  hasNativeBinaries: boolean;
  hasGeneratedArtifacts: boolean;
  contentFingerprintSha256: string | null;
}

async function measurePackageBoundary(
  pkgDir: string,
  computeContentFingerprint: boolean,
  signal?: AbortSignal,
): Promise<PackageMeasurement> {
  let logicalBytes = 0n;
  let uniqueObservedBytes = 0n;
  let allocatedBytes = 0n;
  let physicalSupported = process.platform !== "win32";
  let hasNativeBinaries = false;
  let hasGeneratedArtifacts = false;
  const seenInodes = new Set<string>();
  const fileManifestEntries: string[] = [];

  const queue: string[] = [pkgDir];

  while (queue.length > 0) {
    if (signal?.aborted) break;
    const current = queue.pop();
    if (!current) continue;

    let entries: Dirent[];
    try {
      entries = await fs.readdir(current, { withFileTypes: true });
    } catch {
      continue;
    }

    entries.sort((a, b) => a.name.localeCompare(b.name));

    for (const entry of entries) {
      if (signal?.aborted) break;
      // Enforce package boundary: never count nested node_modules inside the parent package
      if (entry.name === "node_modules") continue;
      if (entry.isSymbolicLink()) continue;

      const full = path.join(current, entry.name);
      let st: BigIntStats;
      try {
        st = await fs.lstat(full, { bigint: true });
      } catch {
        continue;
      }
      if (st.isSymbolicLink()) continue;

      if (st.isDirectory()) {
        if (
          entry.name === "prebuilds" ||
          (entry.name === "Release" && path.basename(current) === "build")
        ) {
          hasGeneratedArtifacts = true;
        }
        queue.push(full);
        continue;
      }

      if (!st.isFile()) continue;

      if (NATIVE_EXT_RE.test(entry.name) || entry.name === "binding.gyp") {
        hasNativeBinaries = true;
      }

      logicalBytes += st.size;
      const key = st.ino > 0n ? `${st.dev.toString()}:${st.ino.toString()}` : null;
      if (!key || !seenInodes.has(key)) {
        if (key) seenInodes.add(key);
        uniqueObservedBytes += st.size;
        if (physicalSupported) {
          if (st.size === 0n) {
            // 0 allocated
          } else if (st.blocks > 0n) {
            allocatedBytes += st.blocks * 512n;
          } else {
            physicalSupported = false;
          }
        }
      }

      if (computeContentFingerprint) {
        const rel = path.relative(pkgDir, full).split(path.sep).join("/");
        // Fast structural + partial/full hash when requested: hash small files (< 128 KiB) or size+rel path
        if (st.size <= 128n * 1024n) {
          try {
            const buf = await fs.readFile(full);
            const fileHash = crypto.createHash("sha256").update(buf).digest("hex");
            fileManifestEntries.push(`${rel}:${st.size.toString(10)}:${fileHash}`);
          } catch {
            fileManifestEntries.push(`${rel}:${st.size.toString(10)}:unreadable`);
          }
        } else {
          fileManifestEntries.push(`${rel}:${st.size.toString(10)}:large`);
        }
      }
    }
  }

  let contentFingerprintSha256: string | null = null;
  if (computeContentFingerprint) {
    fileManifestEntries.sort();
    contentFingerprintSha256 = crypto
      .createHash("sha256")
      .update(fileManifestEntries.join("\n"))
      .digest("hex");
  }

  return {
    logicalBytes,
    uniqueObservedBytes,
    allocatedBytes: physicalSupported ? allocatedBytes : null,
    seenIdentityKeys: seenInodes,
    hasNativeBinaries,
    hasGeneratedArtifacts,
    contentFingerprintSha256,
  };
}

async function readSafePackageManifest(pkgJsonPath: string): Promise<{
  name: string | null;
  version: string | null;
  hasPlatformConstraints: boolean;
  incomplete: boolean;
} | null> {
  try {
    const st = await fs.lstat(pkgJsonPath);
    if (st.isSymbolicLink() || !st.isFile() || st.size > 2 * 1024 * 1024) {
      return null;
    }
    const raw = JSON.parse(await fs.readFile(pkgJsonPath, "utf8")) as Record<string, unknown>;
    const name = typeof raw.name === "string" ? raw.name : null;
    const version = typeof raw.version === "string" ? raw.version : null;
    const hasPlatformConstraints =
      Array.isArray(raw.os) ||
      Array.isArray(raw.cpu) ||
      (raw.engines !== undefined && typeof raw.engines === "object");
    return {
      name,
      version,
      hasPlatformConstraints,
      incomplete: !name || !version,
    };
  } catch {
    return null;
  }
}

export interface DetailedPackageAnalysisResult {
  report: DuplicatePackagesReport;
  instances: InstalledPackageInstance[];
}

export async function analyzeInstalledPackagesDetailed(
  projects: readonly Project[],
  options: { computeContentFingerprints?: boolean; signal?: AbortSignal } = {},
): Promise<DetailedPackageAnalysisResult> {
  const computeFingerprints = options.computeContentFingerprints ?? true;
  const instances: InstalledPackageInstance[] = [];
  const instanceIdentityKeys = new Map<string, Set<string>>();
  const unsupportedLayouts: DuplicatePackagesReport["unsupportedLayouts"] = [];
  const seenCanonicalPackageDirs = new Set<string>();

  for (const project of projects) {
    if (options.signal?.aborted) break;

    // Detect Yarn Plug'n'Play safely without executing .pnp.cjs
    for (const pnpFile of [".pnp.cjs", ".pnp.js", ".pnp.loader.mjs"]) {
      try {
        const pnpPath = path.join(project.path, pnpFile);
        const st = await fs.lstat(pnpPath);
        if (st.isFile()) {
          unsupportedLayouts.push({
            projectId: project.id,
            path: pnpPath,
            layout: "yarn-pnp",
            reason:
              "Yarn Plug'n'Play detected; .pnp.cjs is never executed for security, so installed package layout inspection is unsupported.",
          });
          break;
        }
      } catch {
        // Not PnP
      }
    }

    const rootNm = path.join(project.path, "node_modules");
    try {
      const nmStat = await fs.lstat(rootNm);
      if (nmStat.isSymbolicLink() || !nmStat.isDirectory()) continue;
    } catch {
      continue;
    }

    const nmQueue: Array<{ nmDir: string; isNested: boolean }> = [
      { nmDir: rootNm, isNested: false },
    ];

    while (nmQueue.length > 0) {
      if (options.signal?.aborted) break;
      const item = nmQueue.pop();
      if (!item) continue;

      let entries: Dirent[];
      try {
        entries = await fs.readdir(item.nmDir, { withFileTypes: true });
      } catch {
        continue;
      }

      for (const entry of entries) {
        if (options.signal?.aborted) break;
        const entryPath = path.join(item.nmDir, entry.name);

        if (entry.name === ".pnpm") {
          // Inspect pnpm virtual store packages directly under node_modules/.pnpm/<id>/node_modules/<pkg>
          let storeDirs: Dirent[] = [];
          try {
            storeDirs = await fs.readdir(entryPath, { withFileTypes: true });
          } catch {
            storeDirs = [];
          }
          for (const storeEntry of storeDirs) {
            if (!storeEntry.isDirectory() || storeEntry.isSymbolicLink()) continue;
            const nestedNm = path.join(entryPath, storeEntry.name, "node_modules");
            try {
              const st = await fs.lstat(nestedNm);
              if (!st.isSymbolicLink() && st.isDirectory()) {
                nmQueue.push({ nmDir: nestedNm, isNested: true });
              }
            } catch {
              // ignore
            }
          }
          continue;
        }

        if (entry.name.startsWith(".")) continue;

        const packageDirs: Array<{ pkgDir: string; isSymlink: boolean }> = [];
        if (entry.name.startsWith("@")) {
          if (entry.isSymbolicLink() || !entry.isDirectory()) continue;
          let scopedEntries: Dirent[] = [];
          try {
            scopedEntries = await fs.readdir(entryPath, { withFileTypes: true });
          } catch {
            continue;
          }
          for (const scoped of scopedEntries) {
            packageDirs.push({
              pkgDir: path.join(entryPath, scoped.name),
              isSymlink: scoped.isSymbolicLink(),
            });
          }
        } else {
          packageDirs.push({
            pkgDir: entryPath,
            isSymlink: entry.isSymbolicLink(),
          });
        }

        for (const pkgTarget of packageDirs) {
          if (options.signal?.aborted) break;
          let st: BigIntStats;
          try {
            st = await fs.lstat(pkgTarget.pkgDir, { bigint: true });
          } catch {
            continue;
          }

          // Do not double count symlinked pnpm/workspace pointers; still inspect workspace-link if needed
          if (st.isSymbolicLink() || pkgTarget.isSymlink) {
            continue;
          }
          if (!st.isDirectory()) continue;

          const canonKey =
            process.platform === "win32" ? pkgTarget.pkgDir.toLowerCase() : pkgTarget.pkgDir;
          if (seenCanonicalPackageDirs.has(canonKey)) continue;
          seenCanonicalPackageDirs.add(canonKey);

          const manifestPath = path.join(pkgTarget.pkgDir, "package.json");
          const manifest = await readSafePackageManifest(manifestPath);
          const inferredName = path.basename(pkgTarget.pkgDir);
          const parentDir = path.basename(path.dirname(pkgTarget.pkgDir));
          const fallbackName = parentDir.startsWith("@")
            ? `${parentDir}/${inferredName}`
            : inferredName;

          const pkgName = manifest?.name ?? fallbackName;
          const pkgVersion = manifest?.version ?? "unknown";
          const layout: PackageInstallLayout = pkgTarget.pkgDir.includes(
            `${path.sep}.pnpm${path.sep}`,
          )
            ? "pnpm-virtual-store"
            : item.isNested
              ? "npm-nested"
              : project.packageManager === "yarn"
                ? "yarn-node-modules"
                : project.packageManager === "bun"
                  ? "bun-node-modules"
                  : "npm-flat";

          const measurement = await measurePackageBoundary(
            pkgTarget.pkgDir,
            computeFingerprints,
            options.signal,
          );

          const instanceId = crypto
            .createHash("sha256")
            .update(`${project.id}:${pkgTarget.pkgDir}`)
            .digest("hex")
            .slice(0, 16);

          const instId = `pkg_${instanceId}`;
          instanceIdentityKeys.set(instId, measurement.seenIdentityKeys);
          instances.push({
            instanceId: instId,
            name: pkgName,
            version: pkgVersion,
            location: pkgTarget.pkgDir,
            layout,
            projectId: project.id,
            projectName: project.name,
            packageManager: project.packageManager,
            logicalBytes: measurement.logicalBytes.toString(10),
            uniqueObservedBytes: measurement.uniqueObservedBytes.toString(10),
            allocatedBytes:
              measurement.allocatedBytes !== null ? measurement.allocatedBytes.toString(10) : null,
            manifestPath: manifest ? manifestPath : null,
            hasNativeBinaries: measurement.hasNativeBinaries,
            hasGeneratedArtifacts: measurement.hasGeneratedArtifacts,
            hasPlatformConstraints: manifest?.hasPlatformConstraints ?? false,
            isIncompleteMetadata: manifest?.incomplete ?? true,
            contentFingerprintSha256: measurement.contentFingerprintSha256,
            completeness: manifest ? "complete" : "partial",
          });

          // Queue any nested node_modules inside this package
          const nestedNm = path.join(pkgTarget.pkgDir, "node_modules");
          try {
            const nestedStat = await fs.lstat(nestedNm);
            if (!nestedStat.isSymbolicLink() && nestedStat.isDirectory()) {
              nmQueue.push({ nmDir: nestedNm, isNested: true });
            }
          } catch {
            // No nested node_modules
          }
        }
      }
    }
  }

  // Group identical name@version across instances
  const byNameVersion = new Map<string, InstalledPackageInstance[]>();
  const byName = new Map<string, InstalledPackageInstance[]>();

  for (const inst of instances) {
    const nvKey = `${inst.name}@${inst.version}`;
    const nvList = byNameVersion.get(nvKey);
    if (nvList) nvList.push(inst);
    else byNameVersion.set(nvKey, [inst]);

    const nameList = byName.get(inst.name);
    if (nameList) nameList.push(inst);
    else byName.set(inst.name, [inst]);
  }

  const duplicateVersionGroups: DuplicatePackageGroup[] = [];
  let totalRedundantPackageLogicalBytes = 0n;

  for (const groupInstances of byNameVersion.values()) {
    if (groupInstances.length < 2) continue;
    const first = groupInstances[0];
    if (!first) continue;

    const distinctContentHashes = new Set(
      groupInstances.map((i) => i.contentFingerprintSha256).filter((h): h is string => h !== null),
    );
    const hasContentMismatch = distinctContentHashes.size > 1;
    const hasNativeBinaries = groupInstances.some((i) => i.hasNativeBinaries);
    let totalBytes = 0n;
    let maxInstanceBytes = 0n;

    for (const inst of groupInstances) {
      const b = BigInt(inst.logicalBytes);
      totalBytes += b;
      if (b > maxInstanceBytes) maxInstanceBytes = b;
    }

    // Count unique file identities shared by >= 2 package instances in this group
    const identityOccurrenceCounts = new Map<string, number>();
    for (const inst of groupInstances) {
      const idSet = instanceIdentityKeys.get(inst.instanceId);
      if (!idSet) continue;
      for (const idKey of idSet) {
        identityOccurrenceCounts.set(idKey, (identityOccurrenceCounts.get(idKey) ?? 0) + 1);
      }
    }
    let sharedIdentityCount = 0;
    for (const count of identityOccurrenceCounts.values()) {
      if (count > 1) {
        sharedIdentityCount += 1;
      }
    }

    const redundantBytes =
      !hasContentMismatch && totalBytes > maxInstanceBytes ? totalBytes - maxInstanceBytes : 0n;
    totalRedundantPackageLogicalBytes += redundantBytes;

    const notes: string[] = [];
    if (hasContentMismatch) {
      notes.push(
        `Matching name/version (${first.name}@${first.version}) has ${distinctContentHashes.size} distinct installed content fingerprints; cannot safely assume byte-identical contents.`,
      );
    }
    if (hasNativeBinaries) {
      notes.push(
        "Contains native binary artifacts (.node/.dll/.so/.dylib); ABI/OS compatibility required.",
      );
    }
    if (sharedIdentityCount > 0) {
      notes.push(
        `${sharedIdentityCount} file identities are already shared via hard links across instances of ${first.name}@${first.version}.`,
      );
    }

    duplicateVersionGroups.push({
      name: first.name,
      version: first.version,
      instanceCount: groupInstances.length,
      distinctContentGroupCount: Math.max(1, distinctContentHashes.size),
      hasContentMismatch,
      sharedIdentityCount,
      hasNativeBinaries,
      totalLogicalBytes: totalBytes.toString(10),
      estimatedRedundantLogicalBytes: redundantBytes.toString(10),
      referencingProjectIds: Array.from(new Set(groupInstances.map((i) => i.projectId))).sort(),
      instances: groupInstances,
      notes,
    });
  }

  duplicateVersionGroups.sort((a, b) => {
    const ba = BigInt(b.totalLogicalBytes);
    const aa = BigInt(a.totalLogicalBytes);
    if (ba > aa) return 1;
    if (ba < aa) return -1;
    const nameCmp = a.name.localeCompare(b.name);
    if (nameCmp !== 0) return nameCmp;
    return a.version.localeCompare(b.version);
  });

  const multiVersionPackages: PackageVersionSpread[] = [];
  for (const [name, list] of byName.entries()) {
    const versions = Array.from(new Set(list.map((i) => i.version))).sort();
    if (versions.length < 2) continue;
    let total = 0n;
    for (const inst of list) {
      total += BigInt(inst.logicalBytes);
    }
    multiVersionPackages.push({
      name,
      distinctVersions: versions,
      projectCount: new Set(list.map((i) => i.projectId)).size,
      instanceCount: list.length,
      totalLogicalBytes: total.toString(10),
    });
  }
  multiVersionPackages.sort((a, b) => b.distinctVersions.length - a.distinctVersions.length);

  return {
    report: {
      totalPackageInstances: instances.length,
      distinctPackageNames: byName.size,
      duplicateVersionGroups,
      multiVersionPackages,
      unsupportedLayouts,
      totalRedundantPackageLogicalBytes: totalRedundantPackageLogicalBytes.toString(10),
    },
    instances,
  };
}

export async function analyzeInstalledPackages(
  projects: readonly Project[],
  options: { computeContentFingerprints?: boolean; signal?: AbortSignal } = {},
): Promise<DuplicatePackagesReport> {
  const { report } = await analyzeInstalledPackagesDetailed(projects, options);
  return report;
}
