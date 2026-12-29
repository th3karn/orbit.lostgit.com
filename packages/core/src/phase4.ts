import crypto from "node:crypto";
import path from "node:path";
import {
  assessProjectMigrationCompatibility,
  buildDependencyGraphFromLockfile,
  inspectBackendCapabilities,
  parsePackageManifestFile,
  queryDirectDependencies,
  queryReverseDependencies,
  queryTransitiveDependencies,
  resolveProjectBackend,
  type PackageOperationKind,
} from "@orbit/dependencies";
import {
  assessOfflineReadiness,
  executeInstallationPlan,
  planProjectInstallation,
  runProjectPackageOperation,
  verifyOfflineInIsolation,
  type PlanInstallOptions,
} from "@orbit/installer";
import {
  createMigrationPlan,
  executeAuthorizedMigration,
  planBulkMigration,
  rollbackMigration,
  stageMigrationInIsolation,
} from "@orbit/migration";
import {
  SharedStoreService,
  detectVolumeCapabilities,
  discoverPnpmStore,
  measureDependencySharing,
} from "@orbit/shared-store";
import {
  ORBIT_PHASE4_SCHEMA_VERSION,
  type DependencyOptimizationRecommendation,
  type DependencySharingReport,
  type InstallationResult,
  type MigrationCandidate,
  type NormalizedDependencyGraph,
  type PackageStore,
  type Phase4AuditBundle,
} from "@orbit/types";
import { resolveProjectsUnderRoot, resolveSingleTargetProject, withOrbitStore } from "./phase3.js";

export async function inspectStoreDiagnostics(params: {
  targetPath: string;
  indexPath?: string | undefined;
  explicitStoreDir?: string | undefined;
  runStatus?: boolean | undefined;
  measureUsage?: boolean | undefined;
}): Promise<{
  store: PackageStore | null;
  projectsCount: number;
  crossVolumeCount: number;
  warnings: string[];
}> {
  const warnings: string[] = [];
  const projects = await resolveProjectsUnderRoot(params.targetPath).catch(() => []);
  return withOrbitStore(params.indexPath, async (indexStore) => {
    const svc = new SharedStoreService(indexStore);
    const discovered = await svc.discoverForProject({
      cwd: path.resolve(params.targetPath),
      explicitStoreDir: params.explicitStoreDir,
      runStoreStatus: params.runStatus,
      measureUsage: params.measureUsage,
      allowMutationProbe: false,
    });
    if (!discovered) {
      warnings.push("pnpm executable or store path could not be resolved on this system.");
      return { store: null, projectsCount: projects.length, crossVolumeCount: 0, warnings };
    }

    const assoc = await svc.associateProjectsWithStore({
      projects,
      pkgStore: discovered,
    });
    return {
      store: assoc.updatedStore,
      projectsCount: projects.length,
      crossVolumeCount: assoc.updatedStore.crossVolumeProjectPaths.length,
      warnings: assoc.associations.flatMap((a) => a.warnings),
    };
  });
}

export async function installTargetProject(params: {
  targetPath: string;
  indexPath?: string | undefined;
  options: PlanInstallOptions;
  signal?: AbortSignal | undefined;
}): Promise<InstallationResult> {
  const { project } = await resolveSingleTargetProject(params.targetPath);
  const plan = await planProjectInstallation(project, params.options);
  return withOrbitStore(params.indexPath, (store) =>
    executeInstallationPlan(plan, {
      store,
      signal: params.signal,
    }),
  );
}

export async function executeTargetPackageOp(params: {
  targetPath: string;
  operation: PackageOperationKind;
  packageSpec?: string | undefined;
  dev?: boolean | undefined;
  optional?: boolean | undefined;
  dryRun?: boolean | undefined;
  trustScripts?: boolean | undefined;
  explicitStoreDir?: string | undefined;
  signal?: AbortSignal | undefined;
}) {
  const { project } = await resolveSingleTargetProject(params.targetPath);
  return runProjectPackageOperation({
    project,
    operation: params.operation,
    packageSpec: params.packageSpec,
    dev: params.dev,
    optional: params.optional,
    dryRun: params.dryRun,
    trustScripts: params.trustScripts,
    explicitStoreDir: params.explicitStoreDir,
    signal: params.signal,
  });
}

export async function inspectTargetDependencyGraph(params: {
  targetPath: string;
  packageFilter?: string | undefined;
  indexPath?: string | undefined;
}): Promise<{
  graph: NormalizedDependencyGraph;
  directCount: number;
  reverseDeps: string[];
  transitiveDeps: string[];
}> {
  const { project } = await resolveSingleTargetProject(params.targetPath);
  const manifestRes = await parsePackageManifestFile(path.join(project.path, "package.json"));
  const backend = await resolveProjectBackend(
    project.path,
    manifestRes.manifest,
    project.lockfilePaths,
  );
  const primaryLock =
    project.lockfilePaths.find((p) => {
      const b = path.basename(p).toLowerCase();
      return b === "pnpm-lock.yaml" || b === "package-lock.json" || b === "npm-shrinkwrap.json";
    }) ?? null;

  const graph = await buildDependencyGraphFromLockfile({
    projectId: project.id,
    projectName: project.name,
    projectPath: project.path,
    backend,
    manifest: manifestRes.manifest,
    lockfilePath: primaryLock,
  });

  await withOrbitStore(params.indexPath, async (store) => {
    store.phase4.saveDependencyGraph(graph);
    await store.flush();
  });

  const reverseDeps = params.packageFilter
    ? queryReverseDependencies(graph, params.packageFilter).map((n) => `${n.name}@${n.version}`)
    : [];
  const transitiveDeps = params.packageFilter
    ? queryTransitiveDependencies(graph, params.packageFilter).map((n) => `${n.name}@${n.version}`)
    : [];

  return {
    graph,
    directCount: queryDirectDependencies(graph).length,
    reverseDeps,
    transitiveDeps,
  };
}

export async function inspectTargetSharing(params: {
  targetPath: string;
  explicitStoreDir?: string | undefined;
  indexPath?: string | undefined;
}): Promise<DependencySharingReport> {
  const projects = await resolveProjectsUnderRoot(params.targetPath);
  const discovered = await discoverPnpmStore({
    cwd: path.resolve(params.targetPath),
    explicitStoreDir: params.explicitStoreDir,
    allowMutationProbe: false,
  });
  const firstProj = projects[0];
  const backend =
    projects.length === 1 && firstProj
      ? await resolveProjectBackend(firstProj.path, null, firstProj.lockfilePaths)
      : "pnpm";

  const report = await measureDependencySharing({
    projectId: projects.length === 1 && firstProj ? firstProj.id : null,
    scopePath: path.resolve(params.targetPath),
    projectDirs:
      projects.length > 0 ? projects.map((p) => p.path) : [path.resolve(params.targetPath)],
    backend,
    storePath: discovered?.identity.storePath ?? params.explicitStoreDir ?? null,
  });

  await withOrbitStore(params.indexPath, async (store) => {
    store.phase4.saveSharingReport(report);
    await store.flush();
  });
  return report;
}

export async function generateDependencyOptimizationRecommendations(params: {
  targetPath: string;
  explicitStoreDir?: string | undefined;
}): Promise<{
  candidates: MigrationCandidate[];
  recommendations: DependencyOptimizationRecommendation[];
}> {
  const projects = await resolveProjectsUnderRoot(params.targetPath);
  const storeInfo = await discoverPnpmStore({
    cwd: path.resolve(params.targetPath),
    explicitStoreDir: params.explicitStoreDir,
    allowMutationProbe: false,
  });

  const candidates: MigrationCandidate[] = [];
  const recommendations: DependencyOptimizationRecommendation[] = [];

  for (const proj of projects) {
    const cand = await assessProjectMigrationCompatibility(proj, projects);
    candidates.push(cand);

    if (
      cand.sourceBackend === "npm" &&
      (cand.compatibility === "SUPPORTED" || cand.compatibility === "SUPPORTED_WITH_WARNINGS")
    ) {
      recommendations.push({
        id: `drec_${crypto.randomBytes(4).toString("hex")}`,
        projectId: proj.id,
        projectName: proj.name,
        category: "migrate-npm-to-pnpm",
        priority: "high",
        title: `Evaluate npm -> pnpm migration for ${proj.name}`,
        description: `Project is classified ${cand.compatibility}. Staging isolates lockfile import and compares dependency graphs without modifying source files.`,
        suggestedCommand: `orbit migrate plan "${proj.path}" --to pnpm`,
        evidence: [`Backend: npm`, `Compatibility: ${cand.compatibility}`],
        limitations: [
          "Actual physical disk savings depend on overlap with other pnpm projects on the same volume.",
        ],
      });
    } else if (cand.sourceBackend === "pnpm" && storeInfo) {
      const volCmp = storeInfo.identity.storePath
        ? storeInfo.identity.storePath.slice(0, 2).toLowerCase() ===
          proj.path.slice(0, 2).toLowerCase()
        : true;
      if (!volCmp) {
        recommendations.push({
          id: `drec_${crypto.randomBytes(4).toString("hex")}`,
          projectId: proj.id,
          projectName: proj.name,
          category: "cross-volume-store",
          priority: "high",
          title: `Cross-volume pnpm store detected for ${proj.name}`,
          description: `Project and store (${storeInfo.identity.storePath}) appear on different volumes, preventing hard-link sharing.`,
          suggestedCommand: `orbit store path "${proj.path}"`,
          evidence: [`Project: ${proj.path}`, `Store: ${storeInfo.identity.storePath}`],
          limitations: [
            "Configure a volume-local store manually before expecting hard-link sharing.",
          ],
        });
      }
    }
  }

  return { candidates, recommendations };
}

export async function buildPhase4AuditBundle(params: {
  indexPath?: string | undefined;
  redactPaths?: boolean | undefined;
}): Promise<Phase4AuditBundle> {
  return withOrbitStore(params.indexPath, async (store) => ({
    schemaVersion: ORBIT_PHASE4_SCHEMA_VERSION,
    generatedAt: new Date().toISOString(),
    redactedPaths: Boolean(params.redactPaths),
    stores: store.phase4.listPackageStores(),
    sharingReports: store.phase4.listSharingReports(50),
    migrations: store.phase4.listMigrationResults(50),
    rollbacks: store.phase4.listMigrationRollbacks(50),
    offlineReadiness: store.phase4.listOfflineReadiness(),
    recommendations: [],
  }));
}

export {
  assessOfflineReadiness,
  assessProjectMigrationCompatibility,
  createMigrationPlan,
  detectVolumeCapabilities,
  executeAuthorizedMigration,
  inspectBackendCapabilities,
  planBulkMigration,
  rollbackMigration,
  stageMigrationInIsolation,
  verifyOfflineInIsolation,
};
