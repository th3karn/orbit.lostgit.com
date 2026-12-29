import path from "node:path";
import type { Command } from "commander";
import { devTargetProject } from "@orbit/core";
import { EXIT_CODES, type OrbitExitCode } from "../diagnostics/exit-codes.js";
import { formatJsonOutput } from "../formatters/json.js";
import { type CliStreams } from "../presentation/terminal.js";

export function registerDevCommand(
  program: Command,
  streams: CliStreams,
  setExitCode: (code: OrbitExitCode) => void,
  signal?: AbortSignal,
): void {
  program
    .command("dev")
    .description("Automatically wake dependencies if needed and launch trusted dev script")
    .argument("[path]", "Project directory", ".")
    .option("--dry-run", "Inspect readiness and dev command without executing", false)
    .option("--offline", "Require offline restoration when waking dependencies", false)
    .option("--from-quarantine", "Prefer quarantine restoration when waking", false)
    .option("--trust-scripts", "Explicitly authorize executing project scripts", false)
    .option("--json", "Output JSON preview", false)
    .option("--index-path <path>", "Custom SQLite index path")
    .action(
      async (
        targetArg: string,
        opts: {
          dryRun?: boolean;
          offline?: boolean;
          fromQuarantine?: boolean;
          trustScripts?: boolean;
          json?: boolean;
          indexPath?: string;
        },
      ) => {
        const targetPath = path.resolve(streams.cwd, targetArg);
        const res = await devTargetProject({
          targetPath,
          indexPath: opts.indexPath ?? process.env.ORBIT_INDEX_PATH,
          devOptions: {
            dryRun: Boolean(opts.dryRun),
            offline: Boolean(opts.offline),
            strategy: opts.fromQuarantine ? "from-quarantine" : "auto",
            trustDevScript: Boolean(opts.trustScripts),
            trustProjectScripts: Boolean(opts.trustScripts),
            signal,
          },
        });

        if (opts.json) {
          streams.stdout.write(formatJsonOutput(res as unknown as Record<string, unknown>));
        } else if (!res.launched) {
          streams.stdout.write(
            `Dry-run dev preview: lifecycle=${res.lifecycleBefore} · command="${res.devExecutable} ${res.devArgs.join(" ")}"\n`,
          );
        }

        if (res.exitCode && res.exitCode !== 0) {
          setExitCode(EXIT_CODES.FAILURE);
        }
      },
    );
}
