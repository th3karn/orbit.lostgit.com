import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { buildDryRunCleanupPlan, collectCacheEntries } from "@orbit/cache";
import { ORBIT_BRAND, resolveOrbitConfig } from "@orbit/config";
import { checkGlobalExecutableVersion } from "@orbit/dependencies";
import { createSilentLogger, type OrbitLogger } from "@orbit/logger";
import { scanProjects, scanWorkspaces } from "@orbit/scanner";
import {
  ORBIT_REPORT_SCHEMA_VERSION,
  type CacheEntry,
  type CleanupPlan,
  type OrbitConfig,
  type PlatformInfo,
  type Project,
  type RestorePlan,
  type Runtime,
  type ScanOptions,
  type ScanOptionsInput,
  type ScanRequest,
  type ScanResult,
} from "@orbit/types";
import {
  executeWorkspaceAnalysis,
  type AnalyzeWorkspaceOptions,
  type AnalyzeWorkspaceResult,
} from "./analyze.js";

export interface OrbitAggregateStats {
  rootPath: string;
  generatedAt: string;
  totalProjects: number;
  activeProjects: number;
  missingDependencyProjects: number;
  malformedProjects: number;
  totalDependencyLogicalBytes: number | null;
  totalCacheLogicalBytes: number | null;
  totalBuildLogicalBytes: number | null;
  uniqueContentEstimateBytes: number | null;
  allocatedPhysicalBytes: number | null;
  potentiallyReclaimableBytes: number | null;
  sharedFileCount: number;
  largestProjects: Array<{
    id: string;
    name: string;
    path: string;
    dependencyBytes: number | null;
    cacheBytes: number | null;
    buildBytes: number | null;
    totalLogicalBytes: number | null;
  }>;
  missingDependenciesList: Array<{
    id: string;
    name: string;
    path: string;
    packageManager: Project["packageManager"];
  }>;
  limitations: string[];
}

export interface SupabaseIntegrationBoundary {
  readonly enabled: boolean;
  readonly configured: boolean;
  readonly mode: "local-only" | "cloud-disabled";
  describeStatus(): string;
}

export function createLocalOnlyCloudBoundary(): SupabaseIntegrationBoundary {
  return {
    enabled: false,
    configured: false,
    mode: "local-only",
    describeStatus() {
      return "Orbit Core operates locally with zero Supabase credentials, authentication, or network dependencies.";
    },
  };
}

export function computeStorageStats(scanResult: ScanResult): OrbitAggregateStats {
  const { projects, storageReport } = scanResult;
  const malformedProjects = projects.filter((p) => p.status === "malformed-manifest").length;

  const missingDependenciesList = projects
    .filter((p) => p.status === "missing-dependencies")
    .map((p) => ({
      id: p.id,
      name: p.name,
      path: p.path,
      packageManager: p.packageManager,
    }));

  const largestProjects = [...projects]
    .map((project) => {
      const dep = project.logicalDependencyBytes;
      const cache = project.logicalCacheBytes;
      const build = project.logicalBuildBytes;
      const total =
        dep === null && cache === null && build === null
          ? null
          : (dep ?? 0) + (cache ?? 0) + (build ?? 0);
      return {
        id: project.id,
        name: project.name,
        path: project.path,
        dependencyBytes: dep,
        cacheBytes: cache,
        buildBytes: build,
        totalLogicalBytes: total,
      };
    })
    .sort((a, b) => (b.totalLogicalBytes ?? -1) - (a.totalLogicalBytes ?? -1))
    .slice(0, 10);

  return {
    rootPath: scanResult.rootPath,
    generatedAt: storageReport.generatedAt,
    totalProjects: storageReport.totalProjects,
    activeProjects: storageReport.activeProjects,
    missingDependencyProjects: storageReport.missingDependencyProjects,
    malformedProjects,
    totalDependencyLogicalBytes: storageReport.logicalDependencyBytes,
    totalCacheLogicalBytes: storageReport.logicalCacheBytes,
    totalBuildLogicalBytes: storageReport.logicalBuildBytes,
    uniqueContentEstimateBytes: storageReport.uniqueContentEstimateBytes,
    allocatedPhysicalBytes: storageReport.allocatedPhysicalBytes,
    potentiallyReclaimableBytes: storageReport.potentiallyReclaimableBytes,
    sharedFileCount: storageReport.sharedFileCount,
    largestProjects,
    missingDependenciesList,
    limitations: storageReport.limitations,
  };
}

async function probeFilesystemCapabilities(): Promise<{
  hardLinksSupported: boolean | null;
  symlinksSupported: boolean | null;
  inodeIdentityReliable: boolean | null;
}> {
  const probeDir = await fs.mkdtemp(path.join(os.tmpdir(), "orbit-fs-probe-"));
  let hardLinksSupported: boolean | null = null;
  let symlinksSupported: boolean | null = null;
  let inodeIdentityReliable: boolean | null = null;

  try {
    const source = path.join(probeDir, "source.txt");
    const hardLinkTarget = path.join(probeDir, "hardlink.txt");
    const symLinkTarget = path.join(probeDir, "symlink.txt");

    await fs.writeFile(source, "orbit-probe");
    const sourceStat = await fs.lstat(source, { bigint: true });

    try {
      await fs.link(source, hardLinkTarget);
      const linkStat = await fs.lstat(hardLinkTarget, { bigint: true });
      hardLinksSupported = true;
      inodeIdentityReliable =
        sourceStat.ino > 0n &&
        linkStat.ino === sourceStat.ino &&
        sourceStat.dev === linkStat.dev &&
        linkStat.nlink >= 2n;
    } catch {
      hardLinksSupported = false;
      inodeIdentityReliable = sourceStat.ino > 0n;
    }

    try {
      await fs.symlink(source, symLinkTarget);
      symlinksSupported = true;
    } catch {
      symlinksSupported = false;
    }
  } finally {
    await fs.rm(probeDir, { recursive: true, force: true });
  }

  return {
    hardLinksSupported,
    symlinksSupported,
    inodeIdentityReliable,
  };
}

export async function inspectEnvironment(): Promise<PlatformInfo> {
  const [npm, pnpm, yarn, bun, git, rustc, cargo] = await Promise.all([
    checkGlobalExecutableVersion("npm"),
    checkGlobalExecutableVersion("pnpm"),
    checkGlobalExecutableVersion("yarn"),
    checkGlobalExecutableVersion("bun"),
    checkGlobalExecutableVersion("git"),
    checkGlobalExecutableVersion("rustc"),
    checkGlobalExecutableVersion("cargo"),
  ]);
  const fsCaps = await probeFilesystemCapabilities();

  const runtimes: Runtime[] = [
    {
      name: "node",
      available: true,
      version: process.version,
      executablePath: process.execPath,
      error: null,
    },
    { name: "npm", ...npm },
    { name: "pnpm", ...pnpm },
    { name: "yarn", ...yarn },
    { name: "bun", ...bun },
    { name: "git", ...git },
    { name: "rustc", ...rustc },
    { name: "cargo", ...cargo },
  ];

  const physicalBlockAllocationAvailable = process.platform !== "win32";
  const capabilitiesNote = physicalBlockAllocationAvailable
    ? "POSIX stat blocks and inode identifiers are available for physical block allocation estimates."
    : "Windows NTFS hard-link and inode identities are available via Node.js stat; physical disk block allocation requires native Win32 file-allocation APIs planned for the Rust engine.";

  return {
    schemaVersion: ORBIT_REPORT_SCHEMA_VERSION,
    os: os.type(),
    platform: process.platform,
    arch: process.arch,
    release: os.release(),
    nodeVersion: process.version,
    hardLinksSupported: fsCaps.hardLinksSupported,
    symlinksSupported: fsCaps.symlinksSupported,
    inodeIdentityReliable: fsCaps.inodeIdentityReliable,
    physicalBlockAllocationAvailable,
    capabilitiesNote,
    runtimes,
  };
}

export class OrbitEngine {
  readonly config: OrbitConfig;
  readonly logger: OrbitLogger;
  readonly cloudBoundary: SupabaseIntegrationBoundary;

  constructor(config?: Partial<OrbitConfig>, logger?: OrbitLogger) {
    this.config = resolveOrbitConfig(config);
    this.logger = logger ?? createSilentLogger("core");
    this.cloudBoundary = createLocalOnlyCloudBoundary();
  }

  getInfo() {
    return {
      ...ORBIT_BRAND,
      cloudMode: this.cloudBoundary.mode,
    };
  }

  async scan(
    options: ScanOptionsInput & Pick<ScanOptions, "signal" | "onProgress">,
  ): Promise<ScanResult> {
    return scanProjects(
      {
        maxDepth: this.config.maxDepth,
        concurrency: this.config.concurrency,
        measureStorage: this.config.measureStorage,
        followSymlinks: this.config.followSymlinks,
        excludeDirs: this.config.excludeDirs,
        ...options,
      },
      { logger: this.logger.child("scanner") },
    );
  }

  async scanMany(request: ScanRequest): Promise<ScanResult> {
    return scanWorkspaces(
      {
        maxDepth: this.config.maxDepth,
        concurrency: this.config.concurrency,
        measureStorage: this.config.measureStorage,
        followSymlinks: this.config.followSymlinks,
        excludeDirs: this.config.excludeDirs,
        ...request,
      },
      { logger: this.logger.child("scanner") },
    );
  }

  summarizeStorage(scanResult: ScanResult): OrbitAggregateStats {
    return computeStorageStats(scanResult);
  }

  collectCaches(scanResult: ScanResult): CacheEntry[] {
    return collectCacheEntries(scanResult.projects);
  }

  planCleanupDryRun(scanResult: ScanResult): CleanupPlan {
    return buildDryRunCleanupPlan(scanResult.rootPath, scanResult.projects);
  }

  planRestoreDryRun(project: Project): RestorePlan {
    const command =
      project.packageManager === "pnpm"
        ? "pnpm install --frozen-lockfile"
        : project.packageManager === "npm"
          ? "npm ci"
          : project.packageManager === "yarn"
            ? "yarn install --frozen-lockfile"
            : project.packageManager === "bun"
              ? "bun install --frozen-lockfile"
              : "pnpm install";

    return {
      createdAt: new Date().toISOString(),
      projectId: project.id,
      projectPath: project.path,
      packageManager: project.packageManager,
      lockfilePath: project.lockfilePaths[0] ?? null,
      suggestedCommands: [command],
      executionEnabled: false,
    };
  }

  async analyzeWorkspace(options: AnalyzeWorkspaceOptions): Promise<AnalyzeWorkspaceResult> {
    return executeWorkspaceAnalysis(options, this.config, this.logger);
  }

  async doctor(): Promise<PlatformInfo> {
    return inspectEnvironment();
  }
}

export * from "./analyze.js";
export * from "./phase3.js";
export * from "./phase4.js";

export function createOrbitEngine(
  config?: Partial<OrbitConfig>,
  logger?: OrbitLogger,
): OrbitEngine {
  return new OrbitEngine(config, logger);
}
