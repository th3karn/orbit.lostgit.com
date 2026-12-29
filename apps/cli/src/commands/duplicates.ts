import path from "node:path";
import type { Command } from "commander";
import { loadOrbitConfigFromDirectory } from "@orbit/config/node";
import { createOrbitEngine } from "@orbit/core";
import { OrbitLogger } from "@orbit/logger";
import { DUPLICATE_ANALYSIS_MODES, type DuplicateAnalysisMode } from "@orbit/types";
import { EXIT_CODES, type OrbitExitCode } from "../diagnostics/exit-codes.js";
import { formatJsonOutput } from "../formatters/json.js";
import { renderDuplicatesReport } from "../formatters/phase2-tables.js";
import { shouldUseColor, type CliStreams } from "../presentation/terminal.js";
import { resolveRequestedEngineBackend } from "./engine.js";

export function registerDuplicatesCommand(
  program: Command,
  streams: CliStreams,
  setExitCode: (code: OrbitExitCode) => void,
  signal?: AbortSignal,
): void {
  program
    .command("duplicates")
    .description("Identify byte-duplicate files and repeated installed packages safely")
    .argument("[directory]", "Directory to analyze", ".")
    .option("--json", "Output duplicate file and package analysis JSON", false)
    .option("--engine <engine>", "Execution backend: auto | native | typescript", "auto")
    .option("--mode <mode>", "Analysis mode: quick | standard | deep", "standard")
    .option("--min-size <bytes>", "Minimum file size threshold in bytes", "1024")
    .option("--include-source", "Include source files in duplicate checks", false)
    .option("--no-index", "Run without reading/writing SQLite index")
    .option("--index-path <path>", "Custom SQLite index file path")
    .option("--redact-paths", "Redact local home/root directory prefixes", false)
    .option("--no-color", "Disable ANSI terminal colors")
    .option("--quiet", "Suppress progress output", false)
    .option("--verbose", "Show expanded tables", false)
    .action(
      async (
        directory: string,
        opts: {
          json?: boolean;
          engine?: string;
          mode: string;
          minSize: string;
          includeSource?: boolean;
          index?: boolean;
          indexPath?: string;
          redactPaths?: boolean;
          color: boolean;
          quiet?: boolean;
          verbose?: boolean;
        },
      ) => {
        if (!DUPLICATE_ANALYSIS_MODES.includes(opts.mode as DuplicateAnalysisMode)) {
          streams.stderr.write(
            `Invalid --mode "${opts.mode}". Expected quick, standard, or deep.\n`,
          );
          setExitCode(EXIT_CODES.INVALID_ARGS);
          return;
        }
        const targetDir = path.resolve(streams.cwd, directory);
        const loadedConfig = await loadOrbitConfigFromDirectory(targetDir);
        const isJson = Boolean(opts.json) || loadedConfig.config.outputFormat === "json";
        const backendSel = await resolveRequestedEngineBackend(opts.engine, streams, isJson);
        if (!backendSel) {
          setExitCode(EXIT_CODES.INVALID_ARGS);
          return;
        }
        const logger = new OrbitLogger({
          level: isJson || opts.quiet ? "silent" : loadedConfig.config.logLevel,
          scope: "cli",
          sink: { write: (line) => streams.stderr.write(`${line}\n`) },
        });

        const engine = createOrbitEngine(loadedConfig.config, logger);
        const res = await engine.analyzeWorkspace({
          root: targetDir,
          mode: opts.mode as DuplicateAnalysisMode,
          minFileBytes: BigInt(opts.minSize),
          includeSourceFiles: Boolean(opts.includeSource),
          indexMode: opts.index === false ? "no-index" : "incremental",
          indexPath: opts.indexPath ?? process.env.ORBIT_INDEX_PATH,
          redactPaths: Boolean(opts.redactPaths),
          ...(signal ? { signal } : {}),
        });

        if (isJson) {
          streams.stdout.write(
            formatJsonOutput({
              rootPath: res.bundle.rootPath,
              mode: res.bundle.mode,
              duplicates: res.bundle.duplicates,
              packages: res.bundle.packages,
            } as unknown as Record<string, unknown>),
          );
        } else {
          streams.stdout.write(
            `${renderDuplicatesReport(
              res.bundle.duplicates,
              res.bundle.packages,
              shouldUseColor(streams.isStdoutTty, opts.color === false),
              Boolean(opts.verbose),
            )}\n`,
          );
        }
        if (res.scanResult.summary?.hasRecoverableFailures) {
          setExitCode(EXIT_CODES.PARTIAL_FAILURE);
        }
      },
    );
}
