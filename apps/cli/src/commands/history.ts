import fs from "node:fs/promises";
import path from "node:path";
import type { Command } from "commander";
import { OrbitIndexStore } from "@orbit/indexer";
import { EXIT_CODES, type OrbitExitCode } from "../diagnostics/exit-codes.js";
import { formatJsonOutput } from "../formatters/json.js";
import { renderComparisonTable, renderSnapshotsTable } from "../formatters/phase2-tables.js";
import { parseBoundedInt, shouldUseColor, type CliStreams } from "../presentation/terminal.js";

export function registerHistoryCommand(
  program: Command,
  streams: CliStreams,
  setExitCode: (code: OrbitExitCode) => void,
): void {
  program
    .command("history")
    .description("Inspect persisted storage history snapshots and compare storage deltas")
    .argument("[directory]", "Optional root directory filter", "")
    .option("--json", "Output snapshot history JSON", false)
    .option("--limit <number>", "Maximum snapshots to list", "25")
    .option("--compare <baselineId,targetId>", "Compare two snapshot IDs")
    .option("--index-path <path>", "Custom SQLite index file path")
    .option("--no-color", "Disable ANSI terminal colors")
    .action(
      async (
        directory: string,
        opts: {
          json?: boolean;
          limit: string;
          compare?: string;
          indexPath?: string;
          color: boolean;
        },
      ) => {
        const useColor = shouldUseColor(streams.isStdoutTty, opts.color === false);
        const indexPath = opts.indexPath ?? process.env.ORBIT_INDEX_PATH;
        const store = await OrbitIndexStore.open(indexPath);
        try {
          if (opts.compare) {
            const parts = opts.compare
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean);
            if (parts.length !== 2 || !parts[0] || !parts[1]) {
              streams.stderr.write("Expected --compare <baselineSnapshotId,targetSnapshotId>\n");
              setExitCode(EXIT_CODES.INVALID_ARGS);
              return;
            }
            const cmp = store.compareSnapshots(parts[0], parts[1]);
            if (opts.json) {
              streams.stdout.write(formatJsonOutput(cmp as unknown as Record<string, unknown>));
            } else {
              streams.stdout.write(`${renderComparisonTable(cmp, useColor)}\n`);
            }
            return;
          }

          let rootFilter: string | undefined;
          if (directory.trim().length > 0) {
            const candidate = path.resolve(streams.cwd, directory);
            rootFilter = await fs.realpath(candidate).catch(() => candidate);
          }
          const snapshots = store.listSnapshots(
            rootFilter,
            parseBoundedInt(opts.limit, "--limit", 1, 200),
          );
          if (opts.json) {
            streams.stdout.write(
              formatJsonOutput({ snapshots } as unknown as Record<string, unknown>),
            );
          } else {
            streams.stdout.write(`${renderSnapshotsTable(snapshots, useColor)}\n`);
          }
        } finally {
          await store.close();
        }
      },
    );
}
