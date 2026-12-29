import path from "node:path";
import type {
  DependencyMatrixFilter,
  DependencyMatrixResult,
  DependencyMatrixRow,
  DuplicatePackagesReport,
  InstalledPackageInstance,
  PackageManager,
  Project,
} from "@orbit/types";
import { parseBigIntBytes } from "@orbit/types";
import { parsePackageManifestFile } from "./index.js";

export interface DeclaredDependencyEntry {
  name: string;
  versionSpec: string;
  section: "dependencies" | "devDependencies" | "peerDependencies" | "optionalDependencies";
}

export interface BuildDependencyMatrixInput {
  projects: readonly Project[];
  packagesReport: DuplicatePackagesReport;
  /** Optional complete list of all installed package instances (including non-duplicate packages). */
  installedInstances?: readonly InstalledPackageInstance[] | undefined;
  /** Optional declared dependencies mapped by project ID. */
  declaredDependenciesByProject?:
    ReadonlyMap<string, readonly DeclaredDependencyEntry[]> | undefined;
  /** Optional filesystem volume IDs observed per project ID. */
  volumeIdsByProject?: ReadonlyMap<string, ReadonlySet<string>> | undefined;
}

async function runBounded<T>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T) => Promise<void>,
  signal?: AbortSignal,
): Promise<void> {
  if (items.length === 0) return;
  const limit = Math.max(1, Math.min(concurrency, items.length));
  let index = 0;
  await Promise.all(
    Array.from({ length: limit }, async () => {
      while (index < items.length) {
        if (signal?.aborted) return;
        const current = items[index];
        index += 1;
        if (current !== undefined) {
          await worker(current);
        }
      }
    }),
  );
}

/**
 * Safely collects declared dependencies from project manifests without executing scripts
 * or reading environment files.
 */
export async function collectDeclaredDependencies(
  projects: readonly Project[],
  options: { concurrency?: number; signal?: AbortSignal } = {},
): Promise<Map<string, DeclaredDependencyEntry[]>> {
  const result = new Map<string, DeclaredDependencyEntry[]>();
  const concurrency = Math.max(1, Math.min(16, options.concurrency ?? 8));

  await runBounded(
    projects,
    concurrency,
    async (project) => {
      const manifestPath = path.join(project.path, "package.json");
      const parsed = await parsePackageManifestFile(manifestPath);
      if (!parsed.valid || !parsed.manifest) {
        return;
      }
      const entries: DeclaredDependencyEntry[] = [];
      const addSection = (
        record: Record<string, string>,
        section: DeclaredDependencyEntry["section"],
      ): void => {
        for (const [name, versionSpec] of Object.entries(record)) {
          entries.push({ name, versionSpec, section });
        }
      };
      addSection(parsed.manifest.dependencies, "dependencies");
      addSection(parsed.manifest.devDependencies, "devDependencies");
      addSection(parsed.manifest.peerDependencies, "peerDependencies");
      addSection(parsed.manifest.optionalDependencies, "optionalDependencies");
      result.set(project.id, entries);
    },
    options.signal,
  );

  return result;
}

interface MutableMatrixBucket {
  packageName: string;
  version: string;
  installedCount: number;
  declaredCount: number;
  sharedIdentityCount: number;
  hasContentMismatch: boolean;
  totalLogicalBytes: bigint;
  projectKinds: Map<
    string,
    {
      projectId: string;
      projectName: string;
      packageManager: PackageManager;
      kind: "declared" | "installed" | "both";
    }
  >;
}

/**
 * Builds and queries a filterable cross-project dependency matrix across installed and declared
 * packages, preserving lossless byte totals and honest mismatch indicators.
 */
export function buildDependencyMatrix(
  input: BuildDependencyMatrixInput,
  filter: DependencyMatrixFilter = {},
): DependencyMatrixResult {
  const projectMap = new Map<string, Project>();
  for (const project of input.projects) {
    projectMap.set(project.id, project);
  }

  // Group duplicate metadata lookup by packageName@version
  const groupMeta = new Map<string, { sharedIdentityCount: number; hasContentMismatch: boolean }>();
  for (const group of input.packagesReport.duplicateVersionGroups) {
    groupMeta.set(`${group.name}@${group.version}`, {
      sharedIdentityCount: group.sharedIdentityCount,
      hasContentMismatch: group.hasContentMismatch,
    });
  }

  const allInstances: readonly InstalledPackageInstance[] =
    input.installedInstances ??
    input.packagesReport.duplicateVersionGroups.flatMap((g) => g.instances);

  const buckets = new Map<string, MutableMatrixBucket>();

  const ensureBucket = (packageName: string, version: string): MutableMatrixBucket => {
    const key = `${packageName}@${version}`;
    const existing = buckets.get(key);
    if (existing) return existing;
    const meta = groupMeta.get(key);
    const created: MutableMatrixBucket = {
      packageName,
      version,
      installedCount: 0,
      declaredCount: 0,
      sharedIdentityCount: meta?.sharedIdentityCount ?? 0,
      hasContentMismatch: meta?.hasContentMismatch ?? false,
      totalLogicalBytes: 0n,
      projectKinds: new Map(),
    };
    buckets.set(key, created);
    return created;
  };

  const mergeProjectKind = (
    bucket: MutableMatrixBucket,
    projectId: string,
    projectName: string,
    packageManager: PackageManager,
    kind: "declared" | "installed",
  ): void => {
    const prev = bucket.projectKinds.get(projectId);
    if (!prev) {
      bucket.projectKinds.set(projectId, {
        projectId,
        projectName,
        packageManager,
        kind,
      });
      return;
    }
    if (prev.kind !== kind && prev.kind !== "both") {
      prev.kind = "both";
    }
  };

  for (const inst of allInstances) {
    const bucket = ensureBucket(inst.name, inst.version);
    bucket.installedCount += 1;
    bucket.totalLogicalBytes += parseBigIntBytes(inst.logicalBytes);
    mergeProjectKind(bucket, inst.projectId, inst.projectName, inst.packageManager, "installed");
  }

  if (input.declaredDependenciesByProject) {
    for (const [projectId, declaredList] of input.declaredDependenciesByProject.entries()) {
      const project = projectMap.get(projectId);
      if (!project) continue;
      for (const dep of declaredList) {
        // Match normalized exact version if possible; otherwise keep declared version spec
        const exactClean = dep.versionSpec.replace(/^[~^=v]+/, "");
        const candidateInstalledKey = `${dep.name}@${exactClean}`;
        const existingBucket = buckets.get(candidateInstalledKey);
        const bucket = existingBucket ?? ensureBucket(dep.name, dep.versionSpec);
        bucket.declaredCount += 1;
        mergeProjectKind(bucket, project.id, project.name, project.packageManager, "declared");
      }
    }
  }

  const normalizedPackageName = filter.packageName?.trim().toLowerCase();
  const normalizedVersion = filter.packageVersion?.trim().toLowerCase();
  const normalizedFramework = filter.framework?.trim().toLowerCase();
  const normalizedProjectFilter = filter.projectId?.trim().toLowerCase();
  const minBytes = filter.minBytes ? parseBigIntBytes(filter.minBytes) : null;

  const projectMatchesFilters = (projectId: string): boolean => {
    const proj = projectMap.get(projectId);
    if (normalizedProjectFilter) {
      const matchesId = projectId.toLowerCase() === normalizedProjectFilter;
      const matchesName = proj ? proj.name.toLowerCase().includes(normalizedProjectFilter) : false;
      if (!matchesId && !matchesName) return false;
    }
    if (normalizedFramework) {
      if (!proj) return false;
      const hasFramework = proj.frameworks.some((fw) => fw.toLowerCase() === normalizedFramework);
      if (!hasFramework) return false;
    }
    if (filter.packageManager) {
      if (!proj || proj.packageManager !== filter.packageManager) return false;
    }
    if (filter.volumeId) {
      const vols = input.volumeIdsByProject?.get(projectId);
      if (!vols || !vols.has(filter.volumeId)) return false;
    }
    return true;
  };

  const hasProjectLevelFilters = Boolean(
    normalizedProjectFilter || normalizedFramework || filter.packageManager || filter.volumeId,
  );

  const matchingRows: DependencyMatrixRow[] = [];
  for (const bucket of buckets.values()) {
    if (
      normalizedPackageName &&
      !bucket.packageName.toLowerCase().includes(normalizedPackageName)
    ) {
      continue;
    }
    if (normalizedVersion && !bucket.version.toLowerCase().startsWith(normalizedVersion)) {
      continue;
    }
    if (minBytes !== null && bucket.totalLogicalBytes < minBytes) {
      continue;
    }
    const projects = Array.from(bucket.projectKinds.values()).sort((a, b) =>
      a.projectName.localeCompare(b.projectName),
    );
    if (hasProjectLevelFilters) {
      const matchesAnyProject = projects.some((p) => projectMatchesFilters(p.projectId));
      if (!matchesAnyProject) continue;
    }
    if (filter.duplicatesOnly && bucket.installedCount < 2 && projects.length < 2) {
      continue;
    }

    matchingRows.push({
      packageName: bucket.packageName,
      version: bucket.version,
      projectCount: projects.length,
      instanceCount: bucket.installedCount,
      declaredCount: bucket.declaredCount,
      installedCount: bucket.installedCount,
      sharedIdentityCount: bucket.sharedIdentityCount,
      hasContentMismatch: bucket.hasContentMismatch,
      totalLogicalBytes: bucket.totalLogicalBytes.toString(10),
      projects,
    });
  }

  matchingRows.sort((a, b) => {
    const ba = parseBigIntBytes(a.totalLogicalBytes);
    const bb = parseBigIntBytes(b.totalLogicalBytes);
    if (bb > ba) return 1;
    if (bb < ba) return -1;
    if (b.instanceCount !== a.instanceCount) return b.instanceCount - a.instanceCount;
    const nameCmp = a.packageName.localeCompare(b.packageName);
    if (nameCmp !== 0) return nameCmp;
    return a.version.localeCompare(b.version);
  });

  const page = Math.max(1, Math.floor(filter.page ?? 1));
  const pageSize = Math.max(1, Math.min(500, Math.floor(filter.pageSize ?? 50)));
  const start = (page - 1) * pageSize;

  return {
    totalMatchingPackages: matchingRows.length,
    page,
    pageSize,
    rows: matchingRows.slice(start, start + pageSize),
  };
}
