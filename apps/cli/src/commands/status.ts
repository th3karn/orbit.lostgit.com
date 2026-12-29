import path from "node:path";
import type { Command } from "commander";
import Table from "cli-table3";
import pc from "picocolors";
import { inspectProjectsStatus } from "@orbit/core";
import { type OrbitExitCode } from "../diagnostics/exit-codes.js";
import { formatJsonOutput } from "../formatters/json.js";
import { sanitizeTerminalText, shouldUseColor, type CliStreams } from "../presentation/terminal.js";

export function registerStatusCommand(
  program: Command,
  streams: CliStreams,
  _setExitCode: (code: OrbitExitCode) => void,
): void {
  program
    .command("status")
    .description("Inspect project lifecycle state, protection rules, and restoration readiness")
    .argument("[path]", "Project or workspace root path", ".")
    .option("--json", "Output structured lifecycle status JSON", false)
    .option("--index-path <path>", "Custom SQLite index path")
    .option("--no-color", "Disable ANSI terminal colors")
    .action(
      async (targetArg: string, opts: { json?: boolean; indexPath?: string; color: boolean }) => {
        const targetPath = path.resolve(streams.cwd, targetArg);
        const indexPath = opts.indexPath ?? process.env.ORBIT_INDEX_PATH;
        const snapshots = await inspectProjectsStatus({ targetPath, indexPath });

        if (opts.json) {
          streams.stdout.write(formatJsonOutput({ rootPath: targetPath, projects: snapshots }));
          return;
        }

        const useColor = shouldUseColor(streams.isStdoutTty, opts.color === false);
        const c = pc.createColors(useColor);
        if (snapshots.length === 0) {
          streams.stdout.write(
            `${c.yellow("No projects found at")} ${sanitizeTerminalText(targetPath)}\n`,
          );
          return;
        }

        const table = new Table({
          head: [
            c.bold("Project"),
            c.bold("Lifecycle"),
            c.bold("Readiness"),
            c.bold("Protected"),
            c.bold("Quarantine"),
          ],
          style: { head: [], border: useColor ? ["gray"] : [], compact: true },
        });
        for (const s of snapshots) {
          table.push([
            sanitizeTerminalText(s.project.name),
            s.lifecycle.state,
            s.readiness.readiness,
            s.protectedRules.length > 0 ? c.green("YES") : "no",
            String(s.activeQuarantine.length),
          ]);
        }
        streams.stdout.write(`${table.toString()}\n`);
      },
    );
}
