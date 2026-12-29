import path from "node:path";
import type { Command } from "commander";
import Table from "cli-table3";
import pc from "picocolors";
import {
  assessOfflineReadiness,
  assessProjectMigrationCompatibility,
  buildPhase4AuditBundle,
  createMigrationPlan,
  detectVolumeCapabilities,
  executeAuthorizedMigration,
  executeTargetPackageOp,
  generateDependencyOptimizationRecommendations,
  inspectBackendCapabilities,
  inspectStoreDiagnostics,
  inspectTargetDependencyGraph,
  inspectTargetSharing,
  installTargetProject,
  resolveSingleTargetProject,
  rollbackMigration,
  stageMigrationInIsolation,
  verifyOfflineInIsolation,
  withOrbitStore,
} from "@orbit/core";
import { formatBytes } from "@orbit/storage";
import { EXIT_CODES, type OrbitExitCode } from "../diagnostics/exit-codes.js";
import { formatJsonOutput } from "../formatters/json.js";
import { sanitizeTerminalText, shouldUseColor, type CliStreams } from "../presentation/terminal.js";

export function registerPhase4Commands(
  program: Command,
  streams: CliStreams,
  setExitCode: (code: OrbitExitCode) => void,
  signal?: AbortSignal,
): void {
  // ---- orbit install ----
  program
    .command("install")
    .description(
      "Install dependencies preserving the project's package manager (supports pnpm shared store)",
    )
    .argument("[path]", "Project directory", ".")
    .option("--dry-run", "Preview installation plan without executing", false)
    .option("--offline", "Install strictly offline without network fetches", false)
    .option("--frozen", "Enforce frozen lockfile installation", false)
    .option("--trust-scripts", "Explicitly allow package lifecycle scripts", false)
    .option("--store-dir <dir>", "Explicit pnpm store directory")
    .option("--index-path <path>", "Custom SQLite index path")
    .option("--json", "Output structured JSON", false)
    .action(
      async (
        targetArg: string,
        opts: {
          dryRun?: boolean;
          offline?: boolean;
          frozen?: boolean;
          trustScripts?: boolean;
          storeDir?: string;
          indexPath?: string;
          json?: boolean;
        },
      ) => {
        const res = await installTargetProject({
          targetPath: path.resolve(streams.cwd, targetArg),
          indexPath: opts.indexPath ?? process.env.ORBIT_INDEX_PATH,
          signal,
          options: {
            dryRun: Boolean(opts.dryRun),
            offline: Boolean(opts.offline),
            frozen: opts.frozen ? true : undefined,
            trustScripts: Boolean(opts.trustScripts),
            explicitStoreDir: opts.storeDir,
          },
        });
        if (opts.json) {
          streams.stdout.write(formatJsonOutput(res as unknown as Record<string, unknown>));
        } else {
          streams.stdout.write(
            `Install [${res.backend}/${res.strategy}] executed=${res.executed} success=${res.success} (${Math.round(res.durationMs)}ms) · ${res.commandPreview}\n`,
          );
          if (res.sharingReport) {
            streams.stdout.write(
              `Sharing: ${res.sharingReport.sharingState} · logical=${formatBytes(BigInt(res.sharingReport.totalLogicalBytes))} · unique=${formatBytes(BigInt(res.sharingReport.uniqueIdentityBytes))} · sharedFiles=${res.sharingReport.sharedFileCount}\n`,
            );
          }
          for (const d of res.diagnostics) {
            streams.stderr.write(`[${d.severity}] ${sanitizeTerminalText(d.message)}\n`);
          }
        }
        if (!res.success) {
          setExitCode(EXIT_CODES.FAILURE);
        }
      },
    );

  // ---- orbit add / remove / update / outdated / why ----
  program
    .command("add")
    .description("Add a package using the project's existing package manager")
    .argument("<package>", "Package name or specifier")
    .option("-D, --dev", "Add to devDependencies", false)
    .option("-O, --optional", "Add to optionalDependencies", false)
    .option("--path <dir>", "Project directory", ".")
    .option("--dry-run", "Preview command without executing", false)
    .option("--trust-scripts", "Allow package lifecycle scripts", false)
    .option("--store-dir <dir>", "Explicit pnpm store directory")
    .option("--json", "Output structured JSON", false)
    .action(
      async (
        pkg: string,
        opts: {
          dev?: boolean;
          optional?: boolean;
          path: string;
          dryRun?: boolean;
          trustScripts?: boolean;
          storeDir?: string;
          json?: boolean;
        },
      ) => {
        const res = await executeTargetPackageOp({
          targetPath: path.resolve(streams.cwd, opts.path),
          operation: "add",
          packageSpec: pkg,
          dev: Boolean(opts.dev),
          optional: Boolean(opts.optional),
          dryRun: Boolean(opts.dryRun),
          trustScripts: Boolean(opts.trustScripts),
          explicitStoreDir: opts.storeDir,
          signal,
        });
        if (opts.json) {
          streams.stdout.write(formatJsonOutput(res as unknown as Record<string, unknown>));
        } else {
          streams.stdout.write(
            `[${res.backend}] ${res.commandPreview} (executed=${res.executed})\n`,
          );
        }
        if (res.executed && res.exitCode !== 0) setExitCode(EXIT_CODES.FAILURE);
      },
    );

  program
    .command("remove")
    .description("Remove a package using the project's existing package manager")
    .argument("<package>", "Package name")
    .option("--path <dir>", "Project directory", ".")
    .option("--dry-run", "Preview command without executing", false)
    .option("--json", "Output structured JSON", false)
    .action(async (pkg: string, opts: { path: string; dryRun?: boolean; json?: boolean }) => {
      const res = await executeTargetPackageOp({
        targetPath: path.resolve(streams.cwd, opts.path),
        operation: "remove",
        packageSpec: pkg,
        dryRun: Boolean(opts.dryRun),
        signal,
      });
      if (opts.json) {
        streams.stdout.write(formatJsonOutput(res as unknown as Record<string, unknown>));
      } else {
        streams.stdout.write(`[${res.backend}] ${res.commandPreview} (executed=${res.executed})\n`);
      }
      if (res.executed && res.exitCode !== 0) setExitCode(EXIT_CODES.FAILURE);
    });

  program
    .command("update")
    .description("Update a package using the project's existing package manager")
    .argument("[package]", "Optional package name")
    .option("--path <dir>", "Project directory", ".")
    .option("--dry-run", "Preview command without executing", false)
    .option("--trust-scripts", "Allow package lifecycle scripts", false)
    .option("--json", "Output structured JSON", false)
    .action(
      async (
        pkg: string | undefined,
        opts: { path: string; dryRun?: boolean; trustScripts?: boolean; json?: boolean },
      ) => {
        const res = await executeTargetPackageOp({
          targetPath: path.resolve(streams.cwd, opts.path),
          operation: "update",
          packageSpec: pkg,
          dryRun: Boolean(opts.dryRun),
          trustScripts: Boolean(opts.trustScripts),
          signal,
        });
        if (opts.json) {
          streams.stdout.write(formatJsonOutput(res as unknown as Record<string, unknown>));
        } else {
          streams.stdout.write(
            `[${res.backend}] ${res.commandPreview} (executed=${res.executed})\n`,
          );
        }
        if (res.executed && res.exitCode !== 0) setExitCode(EXIT_CODES.FAILURE);
      },
    );

  program
    .command("outdated")
    .description("Check outdated packages using the project's package manager")
    .argument("[path]", "Project directory", ".")
    .option("--dry-run", "Preview command without executing", false)
    .option("--json", "Output structured JSON", false)
    .action(async (targetArg: string, opts: { dryRun?: boolean; json?: boolean }) => {
      const res = await executeTargetPackageOp({
        targetPath: path.resolve(streams.cwd, targetArg),
        operation: "outdated",
        dryRun: Boolean(opts.dryRun),
        signal,
      });
      if (opts.json) {
        streams.stdout.write(formatJsonOutput(res as unknown as Record<string, unknown>));
      } else {
        streams.stdout.write(`${res.stdout || res.commandPreview}\n`);
      }
    });

  program
    .command("why")
    .description("Explain why a package is installed in the project")
    .argument("<package>", "Package name")
    .argument("[path]", "Project directory", ".")
    .option("--dry-run", "Preview command without executing", false)
    .option("--json", "Output structured JSON", false)
    .action(async (pkg: string, targetArg: string, opts: { dryRun?: boolean; json?: boolean }) => {
      const res = await executeTargetPackageOp({
        targetPath: path.resolve(streams.cwd, targetArg),
        operation: "why",
        packageSpec: pkg,
        dryRun: Boolean(opts.dryRun),
        signal,
      });
      if (opts.json) {
        streams.stdout.write(formatJsonOutput(res as unknown as Record<string, unknown>));
      } else {
        streams.stdout.write(`${res.stdout || res.commandPreview}\n`);
      }
    });

  // ---- orbit store ----
  const storeCmd = program
    .command("store")
    .description("Read-only shared package store diagnostics");

  const runStoreSub = async (
    targetArg: string,
    opts: { storeDir?: string; indexPath?: string; json?: boolean; color?: boolean },
    flags: { runStatus?: boolean; measureUsage?: boolean; mode: string },
  ) => {
    const diag = await inspectStoreDiagnostics({
      targetPath: path.resolve(streams.cwd, targetArg),
      indexPath: opts.indexPath ?? process.env.ORBIT_INDEX_PATH,
      explicitStoreDir: opts.storeDir,
      runStatus: flags.runStatus,
      measureUsage: flags.measureUsage,
    });
    if (opts.json) {
      streams.stdout.write(formatJsonOutput(diag as unknown as Record<string, unknown>));
      return;
    }
    if (!diag.store) {
      streams.stderr.write(`${diag.warnings.join("\n") || "No pnpm store detected."}\n`);
      return;
    }
    const s = diag.store;
    if (flags.mode === "path") {
      streams.stdout.write(`${s.identity.storePath}\n`);
      return;
    }
    streams.stdout.write(
      [
        `Store [${s.identity.backend}] ${s.identity.storePath}`,
        `Exists: ${s.exists} · Volume: ${s.identity.volumeId ?? "unknown"} · Health: ${s.health.status} · pnpm: ${s.packageManagerVersion ?? "missing"}`,
        `Associated projects: ${s.associatedProjectIds.length} · Cross-volume warnings: ${diag.crossVolumeCount}`,
        s.usage
          ? `Store logical: ${formatBytes(BigInt(s.usage.logicalBytes))} · Unique: ${formatBytes(BigInt(s.usage.uniqueIdentityBytes))} · Files: ${s.usage.fileCount}`
          : "",
      ]
        .filter(Boolean)
        .join("\n") + "\n",
    );
  };

  for (const sub of ["list", "path", "status", "usage", "projects", "doctor"] as const) {
    storeCmd
      .command(sub)
      .description(`Inspect shared store ${sub} (read-only)`)
      .argument("[path]", "Project or workspace directory", ".")
      .option("--store-dir <dir>", "Explicit pnpm store directory")
      .option("--index-path <path>", "Custom SQLite index path")
      .option("--json", "Output JSON", false)
      .action(
        (targetArg: string, opts: { storeDir?: string; indexPath?: string; json?: boolean }) =>
          runStoreSub(targetArg, opts, {
            runStatus: sub === "status" || sub === "doctor",
            measureUsage: sub === "usage" || sub === "doctor",
            mode: sub,
          }),
      );
  }

  storeCmd
    .command("capabilities")
    .description("Detect volume hard-link/symlink/junction and backend capabilities")
    .argument("[path]", "Directory path", ".")
    .option("--json", "Output JSON", false)
    .action(async (targetArg: string, opts: { json?: boolean }) => {
      const targetPath = path.resolve(streams.cwd, targetArg);
      const [volume, pnpmCaps, npmCaps] = await Promise.all([
        detectVolumeCapabilities({ targetPath, allowMutationProbe: false }),
        inspectBackendCapabilities("pnpm", targetPath),
        inspectBackendCapabilities("npm", targetPath),
      ]);
      const payload = { volume, backends: [pnpmCaps, npmCaps] };
      if (opts.json) {
        streams.stdout.write(formatJsonOutput(payload as unknown as Record<string, unknown>));
      } else {
        streams.stdout.write(
          `Volume ${volume.mountRoot} (${volume.volumeId ?? "unknown"}) · CoW=${volume.supportsCopyOnWrite} · recommended=${volume.recommendedImportMethod}\n` +
            `pnpm: ${pnpmCaps.versionInfo.available ? pnpmCaps.versionInfo.version : "missing"} · npm: ${npmCaps.versionInfo.available ? npmCaps.versionInfo.version : "missing"}\n`,
        );
      }
    });

  // ---- orbit migrate ----
  const migCmd = program.command("migrate").description("Safe staged npm -> pnpm migration engine");

  migCmd
    .command("check")
    .description("Assess npm -> pnpm migration compatibility without mutating files")
    .argument("[path]", "Project directory", ".")
    .option("--json", "Output JSON", false)
    .action(async (targetArg: string, opts: { json?: boolean }) => {
      const { project, allProjects } = await resolveSingleTargetProject(
        path.resolve(streams.cwd, targetArg),
      );
      const res = await assessProjectMigrationCompatibility(project, allProjects);
      if (opts.json) {
        streams.stdout.write(formatJsonOutput(res as unknown as Record<string, unknown>));
      } else {
        streams.stdout.write(
          `Migration check: ${res.projectName} (${res.sourceBackend} -> pnpm) => ${res.compatibility} · risks=${res.risks.length}\n`,
        );
        for (const r of res.risks) {
          streams.stdout.write(`  [${r.severity}] ${r.code}: ${sanitizeTerminalText(r.message)}\n`);
        }
      }
    });

  migCmd
    .command("plan")
    .description("Create an immutable npm -> pnpm migration plan (dry-run)")
    .argument("[path]", "Project directory", ".")
    .option("--to <backend>", "Target backend (pnpm)", "pnpm")
    .option("--store-dir <dir>", "Explicit pnpm store directory")
    .option("--index-path <path>", "Custom SQLite index path")
    .option("--json", "Output JSON", false)
    .action(
      async (
        targetArg: string,
        opts: { to: string; storeDir?: string; indexPath?: string; json?: boolean },
      ) => {
        if (opts.to !== "pnpm") {
          streams.stderr.write(`Only "--to pnpm" migration is supported in Phase 04.\n`);
          setExitCode(EXIT_CODES.INVALID_ARGS);
          return;
        }
        const { project, allProjects } = await resolveSingleTargetProject(
          path.resolve(streams.cwd, targetArg),
        );
        const plan = await withOrbitStore(opts.indexPath ?? process.env.ORBIT_INDEX_PATH, (store) =>
          createMigrationPlan(store, {
            project,
            allWorkspaceProjects: allProjects,
            explicitStoreDir: opts.storeDir,
          }),
        );
        if (opts.json) {
          streams.stdout.write(formatJsonOutput(plan as unknown as Record<string, unknown>));
        } else {
          streams.stdout.write(
            `Migration plan created: ${plan.migrationPlanId} (${plan.compatibility})\nNext: orbit migrate stage ${plan.migrationPlanId}\n`,
          );
        }
      },
    );

  migCmd
    .command("stage")
    .description("Stage migration inside isolated Orbit directory without touching source project")
    .argument("<planId>", "Migration plan ID")
    .option("--store-dir <dir>", "Explicit pnpm store directory")
    .option("--index-path <path>", "Custom SQLite index path")
    .option("--json", "Output JSON", false)
    .action(
      async (planId: string, opts: { storeDir?: string; indexPath?: string; json?: boolean }) => {
        const res = await withOrbitStore(
          opts.indexPath ?? process.env.ORBIT_INDEX_PATH,
          async (store) => {
            const plan = store.phase4.getMigrationPlan(planId);
            if (!plan) throw new Error(`Migration plan not found: ${planId}`);
            const { project } = await resolveSingleTargetProject(plan.projectPath);
            return stageMigrationInIsolation(store, {
              plan,
              project,
              explicitStoreDir: opts.storeDir,
              signal,
            });
          },
        );
        if (opts.json) {
          streams.stdout.write(formatJsonOutput(res as unknown as Record<string, unknown>));
        } else {
          streams.stdout.write(
            `Staged ${res.migrationPlanId}: installSuccess=${res.installSuccess} · diffs=${res.differences.length} · critical=${res.criticalDifferencesCount}\n`,
          );
        }
      },
    );

  migCmd
    .command("show")
    .description("Display a stored migration plan")
    .argument("<planId>", "Migration plan ID")
    .option("--index-path <path>", "Custom SQLite index path")
    .option("--json", "Output JSON", false)
    .action(async (planId: string, opts: { indexPath?: string; json?: boolean }) => {
      const plan = await withOrbitStore(
        opts.indexPath ?? process.env.ORBIT_INDEX_PATH,
        async (store) => store.phase4.getMigrationPlan(planId),
      );
      if (!plan) {
        streams.stderr.write(`Migration plan not found: ${planId}\n`);
        setExitCode(EXIT_CODES.FAILURE);
        return;
      }
      if (opts.json)
        streams.stdout.write(formatJsonOutput(plan as unknown as Record<string, unknown>));
      else
        streams.stdout.write(
          `${plan.migrationPlanId} [${plan.status}] ${plan.projectName} (${plan.compatibility})\n`,
        );
    });

  migCmd
    .command("diff")
    .description("Inspect semantic dependency differences captured during migration staging")
    .argument("<planId>", "Migration plan ID")
    .option("--index-path <path>", "Custom SQLite index path")
    .option("--json", "Output JSON", false)
    .action(async (planId: string, opts: { indexPath?: string; json?: boolean }) => {
      const plan = await withOrbitStore(
        opts.indexPath ?? process.env.ORBIT_INDEX_PATH,
        async (store) => store.phase4.getMigrationPlan(planId),
      );
      if (!plan) {
        streams.stderr.write(`Migration plan not found: ${planId}\n`);
        setExitCode(EXIT_CODES.FAILURE);
        return;
      }
      if (opts.json) {
        streams.stdout.write(formatJsonOutput({ differences: plan.stagedDifferences }));
      } else {
        for (const d of plan.stagedDifferences) {
          streams.stdout.write(
            `[${d.severity}] ${d.category} ${d.packageName}: ${d.explanation}\n`,
          );
        }
        if (plan.stagedDifferences.length === 0) {
          streams.stdout.write("No semantic dependency differences detected.\n");
        }
      }
    });

  migCmd
    .command("apply")
    .description("Execute an authorized staged migration with backup and quarantine rollback")
    .argument("<planId>", "Migration plan ID")
    .option("--confirm <planId>", "Confirm exact migration plan ID")
    .option(
      "--allow-critical-diff",
      "Explicitly allow critical dependency graph differences",
      false,
    )
    .option("--store-dir <dir>", "Explicit pnpm store directory")
    .option("--quarantine-dir <dir>", "Same-volume quarantine base override")
    .option("--index-path <path>", "Custom SQLite index path")
    .option("--json", "Output JSON", false)
    .action(
      async (
        planId: string,
        opts: {
          confirm?: string;
          allowCriticalDiff?: boolean;
          storeDir?: string;
          quarantineDir?: string;
          indexPath?: string;
          json?: boolean;
        },
      ) => {
        if (opts.confirm !== planId) {
          streams.stderr.write(
            `Authorization required: pass \`--confirm ${planId}\` explicitly.\n`,
          );
          setExitCode(EXIT_CODES.AUTHORIZATION_REQUIRED);
          return;
        }
        const res = await withOrbitStore(
          opts.indexPath ?? process.env.ORBIT_INDEX_PATH,
          async (store) => {
            const plan = store.phase4.getMigrationPlan(planId);
            if (!plan) throw new Error(`Migration plan not found: ${planId}`);
            const { project } = await resolveSingleTargetProject(plan.projectPath);
            return executeAuthorizedMigration(store, {
              plan,
              project,
              confirmPlanId: opts.confirm ?? "",
              allowCriticalDiff: Boolean(opts.allowCriticalDiff),
              explicitStoreDir: opts.storeDir,
              quarantineBaseOverride: opts.quarantineDir,
              signal,
            });
          },
        );
        if (opts.json)
          streams.stdout.write(formatJsonOutput(res as unknown as Record<string, unknown>));
        else {
          streams.stdout.write(
            `Migration ${res.migrationId} => ${res.status} (rollback=${res.rollbackLevel})\n`,
          );
        }
      },
    );

  migCmd
    .command("rollback")
    .description("Roll back a completed or failed Orbit migration safely")
    .argument("<migrationId>", "Migration operation ID")
    .option("--quarantine-dir <dir>", "Same-volume quarantine base override")
    .option("--index-path <path>", "Custom SQLite index path")
    .option("--json", "Output JSON", false)
    .action(
      async (
        migrationId: string,
        opts: { quarantineDir?: string; indexPath?: string; json?: boolean },
      ) => {
        const res = await withOrbitStore(
          opts.indexPath ?? process.env.ORBIT_INDEX_PATH,
          async (store) => {
            const mig = store.phase4.getMigrationResult(migrationId);
            if (!mig) throw new Error(`Migration not found: ${migrationId}`);
            const plan = store.phase4.getMigrationPlan(mig.migrationPlanId);
            if (!plan) throw new Error(`Migration plan not found for ${migrationId}`);
            return rollbackMigration(store, {
              migrationId,
              projectPath: plan.projectPath,
              quarantineBaseOverride: opts.quarantineDir,
            });
          },
        );
        if (opts.json)
          streams.stdout.write(formatJsonOutput(res as unknown as Record<string, unknown>));
        else
          streams.stdout.write(
            `Rollback ${res.rollbackId} => ${res.status} (${res.rollbackLevel})\n`,
          );
      },
    );

  migCmd
    .command("history")
    .description("List persisted migration operations and rollback points")
    .option("--index-path <path>", "Custom SQLite index path")
    .option("--json", "Output JSON", false)
    .action(async (opts: { indexPath?: string; json?: boolean }) => {
      const bundle = await buildPhase4AuditBundle({
        indexPath: opts.indexPath ?? process.env.ORBIT_INDEX_PATH,
      });
      if (opts.json) {
        streams.stdout.write(formatJsonOutput(bundle as unknown as Record<string, unknown>));
      } else {
        for (const m of bundle.migrations) {
          streams.stdout.write(`${m.migrationId} [${m.status}] rollback=${m.rollbackLevel}\n`);
        }
        if (bundle.migrations.length === 0) streams.stdout.write("No migrations recorded.\n");
      }
    });

  // ---- orbit optimize (read-only default) ----
  program
    .command("optimize")
    .description("Generate read-only dependency optimization and migration recommendations")
    .argument("[path]", "Workspace or project directory", ".")
    .option("--dry-run", "Read-only preview (always default)", true)
    .option("--store-dir <dir>", "Explicit pnpm store directory")
    .option("--json", "Output JSON", false)
    .action(async (targetArg: string, opts: { storeDir?: string; json?: boolean }) => {
      const res = await generateDependencyOptimizationRecommendations({
        targetPath: path.resolve(streams.cwd, targetArg),
        explicitStoreDir: opts.storeDir,
      });
      if (opts.json) {
        streams.stdout.write(formatJsonOutput(res as unknown as Record<string, unknown>));
      } else {
        streams.stdout.write(`Optimization Recommendations (${res.recommendations.length}):\n`);
        for (const rec of res.recommendations) {
          streams.stdout.write(`  [${rec.priority}] ${rec.title} -> ${rec.suggestedCommand}\n`);
        }
      }
    });

  // ---- orbit offline ----
  const offCmd = program
    .command("offline")
    .description("Inspect and verify offline install readiness");
  offCmd
    .command("check")
    .description("Check offline readiness without network fetches")
    .argument("[path]", "Project directory", ".")
    .option("--store-dir <dir>", "Explicit pnpm store directory")
    .option("--index-path <path>", "Custom SQLite index path")
    .option("--json", "Output JSON", false)
    .action(
      async (
        targetArg: string,
        opts: { storeDir?: string; indexPath?: string; json?: boolean },
      ) => {
        const { project } = await resolveSingleTargetProject(path.resolve(streams.cwd, targetArg));
        const res = await withOrbitStore(opts.indexPath ?? process.env.ORBIT_INDEX_PATH, (store) =>
          assessOfflineReadiness(project, { store, explicitStoreDir: opts.storeDir }),
        );
        if (opts.json)
          streams.stdout.write(formatJsonOutput(res as unknown as Record<string, unknown>));
        else streams.stdout.write(`Offline readiness (${res.backend}): ${res.state}\n`);
      },
    );

  offCmd
    .command("verify")
    .description("Verify offline installation in an isolated Orbit staging directory")
    .argument("[path]", "Project directory", ".")
    .option("--store-dir <dir>", "Explicit pnpm store directory")
    .option("--index-path <path>", "Custom SQLite index path")
    .option("--json", "Output JSON", false)
    .action(
      async (
        targetArg: string,
        opts: { storeDir?: string; indexPath?: string; json?: boolean },
      ) => {
        const { project } = await resolveSingleTargetProject(path.resolve(streams.cwd, targetArg));
        const res = await withOrbitStore(opts.indexPath ?? process.env.ORBIT_INDEX_PATH, (store) =>
          verifyOfflineInIsolation(project, {
            store,
            explicitStoreDir: opts.storeDir,
            signal,
          }),
        );
        if (opts.json)
          streams.stdout.write(formatJsonOutput(res as unknown as Record<string, unknown>));
        else streams.stdout.write(`Offline verify (${res.backend}): ${res.state}\n`);
        if (res.state !== "OFFLINE_INSTALL_VERIFIED") setExitCode(EXIT_CODES.FAILURE);
      },
    );

  // ---- orbit graph & sharing ----
  program
    .command("graph")
    .description("Inspect normalized dependency graph parsed from lockfile")
    .argument("[path]", "Project directory", ".")
    .option("--package <name>", "Query transitive and reverse dependencies for package")
    .option("--index-path <path>", "Custom SQLite index path")
    .option("--json", "Output JSON", false)
    .action(
      async (targetArg: string, opts: { package?: string; indexPath?: string; json?: boolean }) => {
        const res = await inspectTargetDependencyGraph({
          targetPath: path.resolve(streams.cwd, targetArg),
          packageFilter: opts.package,
          indexPath: opts.indexPath ?? process.env.ORBIT_INDEX_PATH,
        });
        if (opts.json) {
          streams.stdout.write(formatJsonOutput(res as unknown as Record<string, unknown>));
        } else {
          streams.stdout.write(
            `Graph [${res.graph.backend}/${res.graph.lockfileFormat ?? "none"}] nodes=${res.graph.nodes.length} edges=${res.graph.edges.length} direct=${res.directCount} cycles=${res.graph.cyclesDetected}\n`,
          );
          if (opts.package) {
            streams.stdout.write(
              `  Reverse (${opts.package}): ${res.reverseDeps.slice(0, 20).join(", ") || "none"}\n` +
                `  Transitive (${opts.package}): ${res.transitiveDeps.slice(0, 20).join(", ") || "none"}\n`,
            );
          }
        }
      },
    );

  program
    .command("sharing")
    .description("Measure real hard-link dependency sharing across one or more projects")
    .argument("[path]", "Project or workspace directory", ".")
    .option("--store-dir <dir>", "Explicit pnpm store directory")
    .option("--index-path <path>", "Custom SQLite index path")
    .option("--json", "Output JSON", false)
    .option("--no-color", "Disable ANSI terminal colors")
    .action(
      async (
        targetArg: string,
        opts: { storeDir?: string; indexPath?: string; json?: boolean; color?: boolean },
      ) => {
        const rep = await inspectTargetSharing({
          targetPath: path.resolve(streams.cwd, targetArg),
          explicitStoreDir: opts.storeDir,
          indexPath: opts.indexPath ?? process.env.ORBIT_INDEX_PATH,
        });
        if (opts.json) {
          streams.stdout.write(formatJsonOutput(rep as unknown as Record<string, unknown>));
          return;
        }
        const useColor = shouldUseColor(streams.isStdoutTty, opts.color === false);
        const c = pc.createColors(useColor);
        const tbl = new Table({
          head: [c.bold("Metric"), c.bold("Value")],
          style: { head: [], border: useColor ? ["gray"] : [], compact: true },
        });
        tbl.push(
          ["Sharing State", rep.sharingState],
          ["Logical Total", formatBytes(BigInt(rep.totalLogicalBytes))],
          ["Unique Identity Bytes", formatBytes(BigInt(rep.uniqueIdentityBytes))],
          ["Shared Identity Logical", formatBytes(BigInt(rep.sharedIdentityLogicalBytes))],
          ["Distinct Copy Logical", formatBytes(BigInt(rep.distinctCopyLogicalBytes))],
          ["Shared / Total Files", `${rep.sharedFileCount} / ${rep.totalFileCount}`],
          ["Multi-Project Sharing", String(rep.observedMultiProjectSharing)],
        );
        streams.stdout.write(`${tbl.toString()}\n`);
      },
    );

  // ---- orbit benchmark ----
  const benchCmd = program
    .command("benchmark")
    .description(
      "Run controlled synthetic benchmarks inside os.tmpdir() (never modifies real projects)",
    );
  for (const suite of ["install", "sharing", "storage"] as const) {
    benchCmd
      .command(suite)
      .description(`Informational pointer for isolated ${suite} benchmark suite`)
      .option("--json", "Output JSON", false)
      .action((opts: { json?: boolean }) => {
        const msg = `Run controlled synthetic ${suite} benchmark via: pnpm benchmark:${suite}`;
        if (opts.json)
          streams.stdout.write(formatJsonOutput({ suite, command: `pnpm benchmark:${suite}` }));
        else streams.stdout.write(`${msg}\n`);
      });
  }
}
