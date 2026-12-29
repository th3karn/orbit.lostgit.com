import type { Command } from "commander";
import { createOrbitEngine } from "@orbit/core";
import { formatJsonOutput } from "../formatters/json.js";
import { renderDoctorReport } from "../formatters/table.js";
import { shouldUseColor, type CliStreams } from "../presentation/terminal.js";

export function registerDoctorCommand(program: Command, streams: CliStreams): void {
  program
    .command("doctor")
    .description("Inspect OS, package managers, and filesystem capabilities")
    .option("--json", "Output valid machine-readable JSON without ANSI colors", false)
    .action(async (opts: { json?: boolean }) => {
      const isJson = Boolean(opts.json);
      const engine = createOrbitEngine();
      const info = await engine.doctor();
      if (isJson) {
        streams.stdout.write(formatJsonOutput(info as unknown as Record<string, unknown>));
      } else {
        streams.stdout.write(`${renderDoctorReport(info, shouldUseColor(streams.isStdoutTty))}\n`);
      }
    });
}
