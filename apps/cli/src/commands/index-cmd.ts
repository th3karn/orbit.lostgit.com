import type { Command } from "commander";
import { OrbitIndexStore } from "@orbit/indexer";
import { EXIT_CODES, type OrbitExitCode } from "../diagnostics/exit-codes.js";
import { formatJsonOutput } from "../formatters/json.js";
import { renderIndexStatus } from "../formatters/phase2-tables.js";
import { shouldUseColor, type CliStreams } from "../presentation/terminal.js";

export function registerIndexCommand(
  program: Command,
  streams: CliStreams,
  _setExitCode: (code: OrbitExitCode) => void,
): void {
  const indexCmd = program
    .command("index")
    .description("Manage Orbit local SQLite storage index health, stats, and clean rebuild");

  const runAction = async (
    action: "status" | "stats" | "rebuild",
    opts: { json?: boolean; indexPath?: string; color: boolean },
  ): Promise<void> => {
    const useColor = shouldUseColor(streams.isStdoutTty, opts.color === false);
    const store = await OrbitIndexStore.open(opts.indexPath ?? process.env.ORBIT_INDEX_PATH);
    try {
      if (action === "rebuild") {
        await store.rebuild();
      }
      const health = await store.getHealth();
      const stats = await store.getStats();

      if (opts.json) {
        streams.stdout.write(
          formatJsonOutput({
            action,
            health,
            stats,
          } as unknown as Record<string, unknown>),
        );
      } else {
        if (action === "rebuild") {
          streams.stdout.write("Index rebuilt cleanly.\n");
        }
        streams.stdout.write(`${renderIndexStatus(health, stats, useColor)}\n`);
      }
    } finally {
      await store.close();
    }
  };

  for (const sub of ["status", "stats", "rebuild"] as const) {
    indexCmd
      .command(sub)
      .description(
        sub === "rebuild"
          ? "Clear cached index records safely and re-initialize schema"
          : `Display local SQLite index ${sub}`,
      )
      .option("--json", "Output index info as JSON", false)
      .option("--index-path <path>", "Custom SQLite index file path")
      .option("--no-color", "Disable ANSI terminal colors")
      .action(async (opts: { json?: boolean; indexPath?: string; color: boolean }) => {
        await runAction(sub, opts);
      });
  }

  // Fallback exit code helper reference kept intentional
  void EXIT_CODES;
}
