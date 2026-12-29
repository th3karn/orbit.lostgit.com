import path from "node:path";
import type { Command } from "commander";
import { loadOrbitConfigFromDirectory } from "@orbit/config/node";
import { createOrbitEngine } from "@orbit/core";
import { OrbitLogger } from "@orbit/logger";
import {
  DUPLICATE_ANALYSIS_MODES,
  type DuplicateAnalysisMode,
  type PerformanceProfile,
} from "@orbit/types";
import { EXIT_CODES, type OrbitExitCode } from "../diagnostics/exit-codes.js";
import { formatJsonOutput } from "../formatters/json.js";
import { renderAnalyzeSummary } from "../formatters/phase2-tables.js";
import { createProgressReporter } from "../presentation/progress.js";
import { parseBoundedInt, shouldUseColor, type CliStreams } from "../presentation/terminal.js";
import { resolveRequestedEngineBackend } from "./engine.js";

function resolveIndexMode(opts: {
  full?: boolean;
  index?: boolean;
  refresh?: boolean;
}): "incremental" | "full" | "no-index" | "refresh" {
  if (opts.index === false) return "no-index";
  if (opts.refresh) return "refresh";
  if (opts.full) return "full";
  return "incremental";
}

export function registerAnalyzeCommand(
  program: Command,
  streams: CliStreams,
  setExitCode: (code: OrbitExitCode) => void,
  signal?: AbortSignal,
): void {
  program
    .command("analyze")
    .description(
      "Run full Phase 02 read-only storage intelligence, duplicate, and insight analysis",
    )
    .argument("[directory]", "Directory to analyze", ".")
    .option("--json", "Output lossless Phase 02 analysis bundle JSON without ANSI colors", false)
    .option("--engine <engine>", "Execution backend: auto | native | typescript", "auto")
    .option("--mode <mode>", "Analysis depth mode: quick | standard | deep", "standard")
    .option("--depth <number>", "Maximum directory traversal depth")
    .option("--concurrency <number>", "Maximum concurrent filesystem operations")
    .option(
      "--profile <profile>",
      "Resource profile: low-resource | balanced | high-throughput",
      "balanced",
    )
    .option("--min-size <bytes>", "Minimum file size threshold in bytes", "1024")
    .option(
      "--include-source",
      "Opt in to include project source files in duplicate candidate analysis",
      false,
    )
    .option(
      "--incremental",
      "Reuse SQLite hash cache when file identity/size/mtime match (default)",
      true,
    )
    .option("--full", "Recompute hashes while keeping snapshot history", false)
    .option("--no-index", "Run strictly in-memory without opening SQLite index")
    .option("--refresh", "Bypass cached content hashes and update index", false)
    .option("--index-path <path>", "Custom SQLite index file path (defaults to AppData)")
    .option("--redact-paths", "Redact local home/root directory prefixes in output", false)
    .option("--no-color", "Disable ANSI terminal colors")
    .option("--quiet", "Suppress non-essential progress and status messages", false)
    .option("--verbose", "Show full methodology and limitation details", false)
    .action(
      async (
        directory: string,
        opts: {
          json?: boolean;
          engine?: string;
          mode: string;
          depth?: string;
          concurrency?: string;
          profile: string;
          minSize: string;
          includeSource?: boolean;
          full?: boolean;
          index?: boolean;
          refresh?: boolean;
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
        if (!["low-resource", "balanced", "high-throughput"].includes(opts.profile)) {
          streams.stderr.write(`Invalid --profile "${opts.profile}".\n`);
          setExitCode(EXIT_CODES.INVALID_ARGS);
          return;
        }
        if (!/^\d+$/.test(opts.minSize.trim())) {
          streams.stderr.write(
            `Invalid --min-size "${opts.minSize}". Must be non-negative integer bytes.\n`,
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
        const useColor = shouldUseColor(streams.isStdoutTty, opts.color === false);
        const maxDepth =
          opts.depth !== undefined
            ? parseBoundedInt(opts.depth, "--depth", 0, 64)
            : loadedConfig.config.maxDepth;
        const concurrency =
          opts.concurrency !== undefined
            ? parseBoundedInt(opts.concurrency, "--concurrency", 1, 64)
            : undefined;

        const logger = new OrbitLogger({
          level: isJson || opts.quiet ? "silent" : loadedConfig.config.logLevel,
          scope: "cli",
          sink: { write: (line) => streams.stderr.write(`${line}\n`) },
        });

        const engine = createOrbitEngine(loadedConfig.config, logger);
        const progressCb = createProgressReporter(streams, !isJson && !opts.quiet);

        const result = await engine.analyzeWorkspace({
          root: targetDir,
          mode: opts.mode as DuplicateAnalysisMode,
          maxDepth,
          concurrency,
          profile: opts.profile as PerformanceProfile,
          minFileBytes: BigInt(opts.minSize),
          includeSourceFiles: Boolean(opts.includeSource),
          indexMode: resolveIndexMode(opts),
          indexPath: opts.indexPath ?? process.env.ORBIT_INDEX_PATH,
          redactPaths: Boolean(opts.redactPaths),
          ...(signal ? { signal } : {}),
          ...(progressCb ? { onProgress: progressCb } : {}),
        });

        if (result.scanResult.cancelled) {
          setExitCode(EXIT_CODES.INTERRUPTED);
          if (isJson) {
            streams.stdout.write(
              formatJsonOutput(result.bundle as unknown as Record<string, unknown>),
            );
          } else if (!opts.quiet) {
            streams.stderr.write("Analysis cancelled.\n");
          }
          return;
        }

        if (isJson) {
          streams.stdout.write(
            formatJsonOutput(result.bundle as unknown as Record<string, unknown>),
          );
        } else {
          streams.stdout.write(
            `${renderAnalyzeSummary(result.bundle, useColor, Boolean(opts.verbose))}\n`,
          );
        }

        if (result.scanResult.summary?.hasRecoverableFailures) {
          setExitCode(EXIT_CODES.PARTIAL_FAILURE);
        }
      },
    );
}
