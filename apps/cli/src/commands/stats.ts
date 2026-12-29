import path from "node:path";
import type { Command } from "commander";
import { loadOrbitConfigFromDirectory } from "@orbit/config/node";
import { createOrbitEngine } from "@orbit/core";
import { EXIT_CODES, type OrbitExitCode } from "../diagnostics/exit-codes.js";
import { formatJsonOutput } from "../formatters/json.js";
import { renderStatsReport } from "../formatters/table.js";
import { createProgressReporter } from "../presentation/progress.js";
import { parseBoundedInt, shouldUseColor, type CliStreams } from "../presentation/terminal.js";

export function registerStatsCommand(
  program: Command,
  streams: CliStreams,
  setExitCode: (code: OrbitExitCode) => void,
  signal?: AbortSignal,
): void {
  program
    .command("stats")
    .description("Compute aggregate storage statistics and largest projects")
    .argument("[directory]", "Directory to analyze", ".")
    .option("--json", "Output valid machine-readable JSON without ANSI colors", false)
    .option("--depth <number>", "Maximum directory traversal depth")
    .option("--concurrency <number>", "Maximum concurrent filesystem operations")
    .action(
      async (directory: string, opts: { json?: boolean; depth?: string; concurrency?: string }) => {
        const targetDir = path.resolve(streams.cwd, directory);
        const loadedConfig = await loadOrbitConfigFromDirectory(targetDir);
        const isJson = Boolean(opts.json) || loadedConfig.config.outputFormat === "json";
        const maxDepth =
          opts.depth !== undefined
            ? parseBoundedInt(opts.depth, "--depth", 0, 64)
            : loadedConfig.config.maxDepth;
        const concurrency =
          opts.concurrency !== undefined
            ? parseBoundedInt(opts.concurrency, "--concurrency", 1, 64)
            : loadedConfig.config.concurrency;

        const engine = createOrbitEngine({
          ...loadedConfig.config,
          maxDepth,
          concurrency,
          measureStorage: true,
        });
        const progressCb = createProgressReporter(streams, !isJson);
        const result = await engine.scan({
          root: targetDir,
          maxDepth,
          concurrency,
          measureStorage: true,
          ...(signal ? { signal } : {}),
          ...(progressCb ? { onProgress: progressCb } : {}),
        });

        if (result.cancelled) {
          setExitCode(EXIT_CODES.INTERRUPTED);
          if (!isJson) {
            streams.stderr.write("Stats calculation cancelled.\n");
          }
          return;
        }

        const stats = engine.summarizeStorage(result);
        if (isJson) {
          streams.stdout.write(formatJsonOutput(stats as unknown as Record<string, unknown>));
        } else {
          streams.stdout.write(
            `${renderStatsReport(stats, shouldUseColor(streams.isStdoutTty))}\n`,
          );
        }

        if (result.summary?.hasRecoverableFailures) {
          setExitCode(EXIT_CODES.PARTIAL_FAILURE);
        }
      },
    );
}
