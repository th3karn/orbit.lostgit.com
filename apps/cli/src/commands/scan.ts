import path from "node:path";
import type { Command } from "commander";
import { loadOrbitConfigFromDirectory } from "@orbit/config/node";
import { createOrbitEngine } from "@orbit/core";
import { OrbitLogger } from "@orbit/logger";
import { invokeNativeEngineStdio } from "@orbit/native-engine";
import { EXIT_CODES, type OrbitExitCode } from "../diagnostics/exit-codes.js";
import { formatJsonOutput } from "../formatters/json.js";
import { renderScanTable } from "../formatters/table.js";
import { createProgressReporter } from "../presentation/progress.js";
import { parseBoundedInt, shouldUseColor, type CliStreams } from "../presentation/terminal.js";
import { resolveRequestedEngineBackend } from "./engine.js";

export function registerScanCommand(
  program: Command,
  streams: CliStreams,
  setExitCode: (code: OrbitExitCode) => void,
  signal?: AbortSignal,
): void {
  program
    .command("scan")
    .description("Discover JavaScript/TypeScript projects and analyze dependency/cache storage")
    .argument("[directory]", "Directory to scan", ".")
    .option("--json", "Output valid machine-readable JSON without ANSI colors", false)
    .option("--engine <engine>", "Execution backend: auto | native | typescript", "auto")
    .option("--depth <number>", "Maximum directory traversal depth")
    .option("--concurrency <number>", "Maximum concurrent filesystem operations")
    .option("--no-size", "Skip dependency and cache byte size measurement")
    .action(
      async (
        directory: string,
        opts: {
          json?: boolean;
          engine?: string;
          depth?: string;
          concurrency?: string;
          size: boolean;
        },
      ) => {
        const targetDir = path.resolve(streams.cwd, directory);
        const loadedConfig = await loadOrbitConfigFromDirectory(targetDir);
        if (loadedConfig.warning && !opts.json) {
          streams.stderr.write(`Warning: ${loadedConfig.warning}\n`);
        }

        const isJson = Boolean(opts.json) || loadedConfig.config.outputFormat === "json";
        const maxDepth =
          opts.depth !== undefined
            ? parseBoundedInt(opts.depth, "--depth", 0, 64)
            : loadedConfig.config.maxDepth;
        const concurrency =
          opts.concurrency !== undefined
            ? parseBoundedInt(opts.concurrency, "--concurrency", 1, 64)
            : loadedConfig.config.concurrency;
        const measureStorage = opts.size && loadedConfig.config.measureStorage;

        const backendSel = await resolveRequestedEngineBackend(opts.engine, streams, isJson);
        if (!backendSel) {
          setExitCode(EXIT_CODES.INVALID_ARGS);
          return;
        }
        if (backendSel.selected === "native" && backendSel.binaryPath) {
          const resp = await invokeNativeEngineStdio({
            binaryPath: backendSel.binaryPath,
            command: "scan.run",
            payload: {
              roots: [targetDir],
              maxDepth,
              excludeDirs: [],
              measureStorage,
              followSymlinks: false,
            },
          });
          if (!resp.ok) {
            streams.stderr.write(`Native engine error: ${resp.error?.message ?? "unknown"}\n`);
            setExitCode(EXIT_CODES.FAILURE);
            return;
          }
          streams.stdout.write(formatJsonOutput((resp.result ?? {}) as Record<string, unknown>));
          return;
        }

        const logger = new OrbitLogger({
          level: isJson ? "silent" : loadedConfig.config.logLevel,
          scope: "cli",
          sink: { write: (line) => streams.stderr.write(`${line}\n`) },
        });

        const engine = createOrbitEngine(
          {
            ...loadedConfig.config,
            maxDepth,
            concurrency,
            measureStorage,
          },
          logger,
        );

        const progressCb = createProgressReporter(streams, !isJson);
        const result = await engine.scan({
          root: targetDir,
          maxDepth,
          concurrency,
          measureStorage,
          ...(signal ? { signal } : {}),
          ...(progressCb ? { onProgress: progressCb } : {}),
        });

        if (result.cancelled) {
          setExitCode(EXIT_CODES.INTERRUPTED);
          if (isJson) {
            streams.stdout.write(formatJsonOutput(result as unknown as Record<string, unknown>));
          } else {
            streams.stderr.write("Scan cancelled.\n");
          }
          return;
        }

        if (isJson) {
          streams.stdout.write(formatJsonOutput(result as unknown as Record<string, unknown>));
        } else {
          streams.stdout.write(`${renderScanTable(result, shouldUseColor(streams.isStdoutTty))}\n`);
        }

        if (result.summary?.hasRecoverableFailures) {
          setExitCode(EXIT_CODES.PARTIAL_FAILURE);
        }
      },
    );
}
