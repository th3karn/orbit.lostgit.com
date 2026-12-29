import path from "node:path";
import type { Command } from "commander";
import { loadOrbitConfigFromDirectory } from "@orbit/config/node";
import { createOrbitEngine } from "@orbit/core";
import { OrbitLogger } from "@orbit/logger";
import { formatBytes } from "@orbit/storage";
import { parseBigIntBytes } from "@orbit/types";
import Table from "cli-table3";
import pc from "picocolors";
import { EXIT_CODES, type OrbitExitCode } from "../diagnostics/exit-codes.js";
import { formatJsonOutput } from "../formatters/json.js";
import { sanitizeTerminalText, shouldUseColor, type CliStreams } from "../presentation/terminal.js";

export function registerInsightsCommand(
  program: Command,
  streams: CliStreams,
  setExitCode: (code: OrbitExitCode) => void,
  signal?: AbortSignal,
): void {
  program
    .command("insights")
    .description(
      "View project inactivity indicators and overlap-aware optimization recommendations",
    )
    .argument("[directory]", "Directory to analyze", ".")
    .option("--json", "Output insights JSON", false)
    .option("--no-index", "Skip SQLite index read/write")
    .option("--index-path <path>", "Custom SQLite index file path")
    .option("--redact-paths", "Redact local paths", false)
    .option("--no-color", "Disable ANSI terminal colors")
    .option("--quiet", "Suppress status logs", false)
    .action(
      async (
        directory: string,
        opts: {
          json?: boolean;
          index?: boolean;
          indexPath?: string;
          redactPaths?: boolean;
          color: boolean;
          quiet?: boolean;
        },
      ) => {
        const targetDir = path.resolve(streams.cwd, directory);
        const loadedConfig = await loadOrbitConfigFromDirectory(targetDir);
        const isJson = Boolean(opts.json) || loadedConfig.config.outputFormat === "json";
        const useColor = shouldUseColor(streams.isStdoutTty, opts.color === false);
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
          redactPaths: Boolean(opts.redactPaths),
          ...(signal ? { signal } : {}),
        });

        if (isJson) {
          streams.stdout.write(
            formatJsonOutput({
              rootPath: res.bundle.rootPath,
              inactivity: res.bundle.inactivity,
              recommendations: res.bundle.recommendations,
              estimatedOptimizationOpportunity:
                res.bundle.measurements.estimatedOptimizationOpportunity,
            } as unknown as Record<string, unknown>),
          );
        } else {
          const c = pc.createColors(useColor);
          const lines: string[] = [c.bold("Project Activity Indicators (Source-Mtime Based)")];
          const actTable = new Table({
            head: [
              c.bold("Project"),
              c.bold("Category"),
              c.bold("Age (days)"),
              c.bold("Last Source Edit"),
            ],
            style: { head: [], border: useColor ? ["gray"] : [], compact: true },
          });
          for (const item of res.bundle.inactivity) {
            actTable.push([
              sanitizeTerminalText(item.projectName),
              item.category,
              item.daysSinceObservedSourceActivity !== null
                ? String(item.daysSinceObservedSourceActivity)
                : "unknown",
              item.latestObservedSourceTimestamp ?? "unknown",
            ]);
          }
          lines.push(actTable.toString());
          lines.push("");
          lines.push(
            `${c.bold("Recommendations")} (Total overlap-adjusted opportunity: ${
              res.bundle.measurements.estimatedOptimizationOpportunity.bytes
                ? formatBytes(
                    parseBigIntBytes(
                      res.bundle.measurements.estimatedOptimizationOpportunity.bytes,
                    ),
                  )
                : "0 B"
            })`,
          );
          for (const rec of res.bundle.recommendations) {
            lines.push(
              `  - [${rec.confidence}/${rec.risk}] ${sanitizeTerminalText(rec.title)} (Adj: ${formatBytes(parseBigIntBytes(rec.overlapAdjustedLogicalOpportunityBytes))})`,
            );
          }
          streams.stdout.write(`${lines.join("\n")}\n`);
        }

        if (res.scanResult.summary?.hasRecoverableFailures) {
          setExitCode(EXIT_CODES.PARTIAL_FAILURE);
        }
      },
    );
}
