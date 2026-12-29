import path from "node:path";
import type { Command } from "commander";
import { loadOrbitConfigFromDirectory } from "@orbit/config/node";
import { createOrbitEngine } from "@orbit/core";
import { OrbitLogger } from "@orbit/logger";
import {
  formatAnalysisCsv,
  formatAnalysisHtml,
  formatAnalysisJson,
  writeReportFileSafely,
  type CsvReportSection,
} from "@orbit/reports";
import {
  DUPLICATE_ANALYSIS_MODES,
  type DuplicateAnalysisMode,
  type ReportFormat,
} from "@orbit/types";
import { EXIT_CODES, type OrbitExitCode } from "../diagnostics/exit-codes.js";
import { type CliStreams } from "../presentation/terminal.js";

export function registerReportCommand(
  program: Command,
  streams: CliStreams,
  setExitCode: (code: OrbitExitCode) => void,
  signal?: AbortSignal,
): void {
  program
    .command("report")
    .description("Export Orbit Phase 02 analysis reports in JSON, CSV, or self-contained HTML")
    .argument("[directory]", "Directory to analyze", ".")
    .option("--format <format>", "Report format: json | csv | html", "json")
    .option(
      "--section <section>",
      "CSV section: projects | duplicates | packages | recommendations",
      "projects",
    )
    .option("--output <file>", "Write report atomically to output file instead of stdout")
    .option("--overwrite", "Overwrite output file if it already exists", false)
    .option("--mode <mode>", "Analysis mode: quick | standard | deep", "standard")
    .option("--redact-paths", "Redact local paths inside exported report", false)
    .option("--no-index", "Run without reading/writing SQLite index")
    .option("--index-path <path>", "Custom SQLite index file path")
    .option("--quiet", "Suppress progress/status stderr messages", false)
    .action(
      async (
        directory: string,
        opts: {
          format: string;
          section: string;
          output?: string;
          overwrite?: boolean;
          mode: string;
          redactPaths?: boolean;
          index?: boolean;
          indexPath?: string;
          quiet?: boolean;
        },
      ) => {
        if (!["json", "csv", "html"].includes(opts.format)) {
          streams.stderr.write(`Invalid --format "${opts.format}". Expected json, csv, or html.\n`);
          setExitCode(EXIT_CODES.INVALID_ARGS);
          return;
        }
        if (!["projects", "duplicates", "packages", "recommendations"].includes(opts.section)) {
          streams.stderr.write(`Invalid --section "${opts.section}".\n`);
          setExitCode(EXIT_CODES.INVALID_ARGS);
          return;
        }
        if (!DUPLICATE_ANALYSIS_MODES.includes(opts.mode as DuplicateAnalysisMode)) {
          streams.stderr.write(`Invalid --mode "${opts.mode}".\n`);
          setExitCode(EXIT_CODES.INVALID_ARGS);
          return;
        }

        const targetDir = path.resolve(streams.cwd, directory);
        const loadedConfig = await loadOrbitConfigFromDirectory(targetDir);
        const logger = new OrbitLogger({
          level: opts.output && !opts.quiet ? loadedConfig.config.logLevel : "silent",
          scope: "cli",
          sink: { write: (line) => streams.stderr.write(`${line}\n`) },
        });
        const engine = createOrbitEngine(loadedConfig.config, logger);
        const res = await engine.analyzeWorkspace({
          root: targetDir,
          mode: opts.mode as DuplicateAnalysisMode,
          indexMode: opts.index === false ? "no-index" : "incremental",
          indexPath: opts.indexPath ?? process.env.ORBIT_INDEX_PATH,
          redactPaths: Boolean(opts.redactPaths),
          ...(signal ? { signal } : {}),
        });

        const fmt = opts.format as ReportFormat;
        const payload =
          fmt === "json"
            ? `${formatAnalysisJson(res.bundle, { redactPaths: false })}\n`
            : fmt === "csv"
              ? formatAnalysisCsv(res.bundle, {
                  redactPaths: false,
                  section: opts.section as CsvReportSection,
                })
              : formatAnalysisHtml(res.bundle, { redactPaths: false });

        if (opts.output) {
          const outPath = path.resolve(streams.cwd, opts.output);
          const written = await writeReportFileSafely(outPath, payload, {
            overwrite: Boolean(opts.overwrite),
          });
          if (!opts.quiet) {
            streams.stderr.write(`Report written to ${written}\n`);
          }
        } else {
          streams.stdout.write(payload);
        }

        if (res.scanResult.summary?.hasRecoverableFailures) {
          setExitCode(EXIT_CODES.PARTIAL_FAILURE);
        }
      },
    );
}
