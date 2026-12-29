import path from "node:path";
import type { Command } from "commander";
import { loadOrbitConfigFromDirectory } from "@orbit/config/node";
import { createOrbitEngine } from "@orbit/core";
import { OrbitLogger } from "@orbit/logger";
import { PACKAGE_MANAGERS, type PackageManager } from "@orbit/types";
import { EXIT_CODES, type OrbitExitCode } from "../diagnostics/exit-codes.js";
import { formatJsonOutput } from "../formatters/json.js";
import { renderDependencyMatrixTable } from "../formatters/phase2-tables.js";
import { parseBoundedInt, shouldUseColor, type CliStreams } from "../presentation/terminal.js";

export function registerDepsCommand(
  program: Command,
  streams: CliStreams,
  setExitCode: (code: OrbitExitCode) => void,
  signal?: AbortSignal,
): void {
  program
    .command("deps")
    .description("Query cross-project installed and declared package dependency matrix")
    .argument("[directory]", "Directory to analyze", ".")
    .option("--json", "Output dependency matrix JSON", false)
    .option("--package <name>", "Filter by package name substring")
    .option("--pkg-version <version>", "Filter by version prefix")
    .option("--project <idOrName>", "Filter by project ID or name")
    .option("--framework <name>", "Filter by detected framework")
    .option("--pm <manager>", "Filter by package manager (npm|pnpm|yarn|bun)")
    .option(
      "--duplicates-only",
      "Only show packages appearing across >= 2 projects or copies",
      false,
    )
    .option("--page <number>", "Page number", "1")
    .option("--page-size <number>", "Page size", "50")
    .option("--no-index", "Skip SQLite index read/write")
    .option("--index-path <path>", "Custom SQLite index file path")
    .option("--no-color", "Disable ANSI terminal colors")
    .option("--quiet", "Suppress status logs", false)
    .action(
      async (
        directory: string,
        opts: {
          json?: boolean;
          package?: string;
          pkgVersion?: string;
          project?: string;
          framework?: string;
          pm?: string;
          duplicatesOnly?: boolean;
          page: string;
          pageSize: string;
          index?: boolean;
          indexPath?: string;
          color: boolean;
          quiet?: boolean;
        },
      ) => {
        if (opts.pm && !PACKAGE_MANAGERS.includes(opts.pm as PackageManager)) {
          streams.stderr.write(`Invalid --pm "${opts.pm}".\n`);
          setExitCode(EXIT_CODES.INVALID_ARGS);
          return;
        }
        const targetDir = path.resolve(streams.cwd, directory);
        const loadedConfig = await loadOrbitConfigFromDirectory(targetDir);
        const isJson = Boolean(opts.json) || loadedConfig.config.outputFormat === "json";
        const logger = new OrbitLogger({
          level: isJson || opts.quiet ? "silent" : loadedConfig.config.logLevel,
          scope: "cli",
          sink: { write: (line) => streams.stderr.write(`${line}\n`) },
        });

        const engine = createOrbitEngine(loadedConfig.config, logger);
        const res = await engine.analyzeWorkspace({
          root: targetDir,
          mode: "standard",
          indexMode: opts.index === false ? "no-index" : "incremental",
          indexPath: opts.indexPath ?? process.env.ORBIT_INDEX_PATH,
          matrixFilter: {
            packageName: opts.package,
            packageVersion: opts.pkgVersion,
            projectId: opts.project,
            framework: opts.framework,
            packageManager: opts.pm as PackageManager | undefined,
            duplicatesOnly: Boolean(opts.duplicatesOnly),
            page: parseBoundedInt(opts.page, "--page", 1, 10000),
            pageSize: parseBoundedInt(opts.pageSize, "--page-size", 1, 500),
          },
          ...(signal ? { signal } : {}),
        });

        if (isJson) {
          streams.stdout.write(
            formatJsonOutput(res.dependencyMatrix as unknown as Record<string, unknown>),
          );
        } else {
          streams.stdout.write(
            `${renderDependencyMatrixTable(
              res.dependencyMatrix,
              shouldUseColor(streams.isStdoutTty, opts.color === false),
            )}\n`,
          );
        }
        if (res.scanResult.summary?.hasRecoverableFailures) {
          setExitCode(EXIT_CODES.PARTIAL_FAILURE);
        }
      },
    );
}
