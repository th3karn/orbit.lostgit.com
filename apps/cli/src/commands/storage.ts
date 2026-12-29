import path from "node:path";
import type { Command } from "commander";
import { loadOrbitConfigFromDirectory } from "@orbit/config/node";
import { createOrbitEngine } from "@orbit/core";
import { OrbitLogger } from "@orbit/logger";
import { formatBytes } from "@orbit/storage";
import { parseBigIntBytes, type DuplicateAnalysisMode } from "@orbit/types";
import { EXIT_CODES, type OrbitExitCode } from "../diagnostics/exit-codes.js";
import { formatJsonOutput } from "../formatters/json.js";
import { renderSevenMeasurementsTable } from "../formatters/phase2-tables.js";
import { sanitizeTerminalText, shouldUseColor, type CliStreams } from "../presentation/terminal.js";
import { resolveRequestedEngineBackend } from "./engine.js";

export function registerStorageCommand(
  program: Command,
  streams: CliStreams,
  setExitCode: (code: OrbitExitCode) => void,
  signal?: AbortSignal,
): void {
  program
    .command("storage")
    .description("Report the 7 precision storage measurements, identities, and detected stores")
    .argument("[directory]", "Directory to analyze", ".")
    .option("--json", "Output measurement report JSON", false)
    .option("--engine <engine>", "Execution backend: auto | native | typescript", "auto")
    .option("--mode <mode>", "Analysis mode: quick | standard | deep", "standard")
    .option("--no-index", "Skip SQLite index read/write")
    .option("--index-path <path>", "Custom SQLite index file path")
    .option("--redact-paths", "Redact local directory prefixes", false)
    .option("--no-color", "Disable ANSI terminal colors")
    .option("--quiet", "Suppress non-essential output", false)
    .option("--verbose", "Show full method details and limitations", false)
    .action(
      async (
        directory: string,
        opts: {
          json?: boolean;
          engine?: string;
          mode: string;
          index?: boolean;
          indexPath?: string;
          redactPaths?: boolean;
          color: boolean;
          quiet?: boolean;
          verbose?: boolean;
        },
      ) => {
        const targetDir = path.resolve(streams.cwd, directory);
        const loadedConfig = await loadOrbitConfigFromDirectory(targetDir);
        const isJson = Boolean(opts.json) || loadedConfig.config.outputFormat === "json";
        const backendSel = await resolveRequestedEngineBackend(opts.engine, streams, isJson);
        if (!backendSel) {
          setExitCode(EXIT_CODES.INVALID_ARGS);
          return;
        }
        const useColor = shouldUseColor(streams.isStdoutTty, opts.color === false);
        const logger = new OrbitLogger({
          level: isJson || opts.quiet ? "silent" : loadedConfig.config.logLevel,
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

        if (isJson) {
          streams.stdout.write(
            formatJsonOutput({
              rootPath: res.bundle.rootPath,
              measurements: res.bundle.measurements,
              identitySummary: res.bundle.identitySummary,
              stores: res.bundle.stores,
            } as unknown as Record<string, unknown>),
          );
        } else {
          const lines = [
            renderSevenMeasurementsTable(res.bundle.measurements, useColor, Boolean(opts.verbose)),
          ];
          if (res.bundle.stores.length > 0) {
            lines.push("");
            lines.push("Detected Package Stores & Caches:");
            for (const s of res.bundle.stores) {
              lines.push(
                `  - ${s.storeType}: ${formatBytes(parseBigIntBytes(s.logicalBytes))} (${s.fileCount} files, ${s.hardLinkedFileCount} hard-linked) at ${sanitizeTerminalText(s.path)}`,
              );
            }
          }
          streams.stdout.write(`${lines.join("\n")}\n`);
        }

        if (res.scanResult.summary?.hasRecoverableFailures) {
          setExitCode(EXIT_CODES.PARTIAL_FAILURE);
        }
      },
    );
}
