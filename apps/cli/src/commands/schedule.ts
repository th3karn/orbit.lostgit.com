import type { Command } from "commander";
import {
  disableSchedule,
  getScheduleStatus,
  previewScheduledMaintenance,
  withOrbitStore,
} from "@orbit/core";
import { type OrbitExitCode } from "../diagnostics/exit-codes.js";
import { formatJsonOutput } from "../formatters/json.js";
import { type CliStreams } from "../presentation/terminal.js";

export function registerScheduleCommand(
  program: Command,
  streams: CliStreams,
  _setExitCode: (code: OrbitExitCode) => void,
): void {
  const sched = program
    .command("schedule")
    .description("Inspect optional internal maintenance scheduling status (disabled by default)");

  sched
    .command("status")
    .description("Show current scheduling configuration and limitations")
    .option("--json", "Output JSON", false)
    .option("--index-path <path>", "Custom SQLite index path")
    .action(async (opts: { json?: boolean; indexPath?: string }) => {
      const status = await withOrbitStore(
        opts.indexPath ?? process.env.ORBIT_INDEX_PATH,
        async (store) => getScheduleStatus(store),
      );
      if (opts.json) {
        streams.stdout.write(formatJsonOutput(status as unknown as Record<string, unknown>));
      } else {
        streams.stdout.write(
          `Schedule: ${status.enabled ? "enabled" : "disabled"} (${status.interval}) · ${status.mode}\n${status.limitationNote}\n`,
        );
      }
    });

  sched
    .command("preview")
    .description("Preview read-only maintenance actions")
    .option("--json", "Output JSON", false)
    .option("--index-path <path>", "Custom SQLite index path")
    .action(async (opts: { json?: boolean; indexPath?: string }) => {
      const preview = await withOrbitStore(
        opts.indexPath ?? process.env.ORBIT_INDEX_PATH,
        async (store) => previewScheduledMaintenance(store),
      );
      if (opts.json) {
        streams.stdout.write(formatJsonOutput(preview as unknown as Record<string, unknown>));
      } else {
        streams.stdout.write("Scheduled Maintenance Preview (Read-Only):\n");
        for (const act of preview.actions) {
          streams.stdout.write(`  - ${act}\n`);
        }
      }
    });

  sched
    .command("disable")
    .description("Disable optional maintenance schedule")
    .option("--json", "Output JSON", false)
    .option("--index-path <path>", "Custom SQLite index path")
    .action(async (opts: { json?: boolean; indexPath?: string }) => {
      const pol = await withOrbitStore(opts.indexPath ?? process.env.ORBIT_INDEX_PATH, (store) =>
        disableSchedule(store),
      );
      if (opts.json) {
        streams.stdout.write(formatJsonOutput(pol as unknown as Record<string, unknown>));
      } else {
        streams.stdout.write("Optional scheduled maintenance disabled.\n");
      }
    });
}
