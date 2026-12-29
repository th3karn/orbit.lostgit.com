import path from "node:path";
import type { Command } from "commander";
import { wakeTargetProject } from "@orbit/core";
import { type OrbitExitCode } from "../diagnostics/exit-codes.js";
import { formatJsonOutput } from "../formatters/json.js";
import { type CliStreams } from "../presentation/terminal.js";

export function registerWakeCommand(
  program: Command,
  streams: CliStreams,
  _setExitCode: (code: OrbitExitCode) => void,
  signal?: AbortSignal,
): void {
  program
    .command("wake")
    .description("Restore dependencies for a hibernated project from quarantine or lockfile")
    .argument("[path]", "Project directory", ".")
    .option("--verify", "Preview readiness & restore command without executing", false)
    .option("--offline", "Require offline installation without network fallback", false)
    .option("--from-quarantine", "Restore directly from Orbit quarantine entry", false)
    .option("--reinstall", "Reinstall via package manager using original lockfile", false)
    .option(
      "--allow-lockfile-change",
      "Allow restoration even if lockfile changed since sleep",
      false,
    )
    .option("--trust-scripts", "Enable lifecycle scripts during installation", false)
    .option("--json", "Output restoration result JSON", false)
    .option("--index-path <path>", "Custom SQLite index path")
    .action(
      async (
        targetArg: string,
        opts: {
          verify?: boolean;
          offline?: boolean;
          fromQuarantine?: boolean;
          reinstall?: boolean;
          allowLockfileChange?: boolean;
          trustScripts?: boolean;
          json?: boolean;
          indexPath?: string;
        },
      ) => {
        const targetPath = path.resolve(streams.cwd, targetArg);
        const strategy = opts.fromQuarantine
          ? ("from-quarantine" as const)
          : opts.reinstall
            ? ("reinstall" as const)
            : ("auto" as const);

        const res = await wakeTargetProject({
          targetPath,
          indexPath: opts.indexPath ?? process.env.ORBIT_INDEX_PATH,
          wakeOptions: {
            strategy,
            verifyOnly: Boolean(opts.verify),
            offline: Boolean(opts.offline),
            allowLockfileChange: Boolean(opts.allowLockfileChange),
            trustProjectScripts: Boolean(opts.trustScripts),
            signal,
          },
        });

        if (opts.json) {
          streams.stdout.write(formatJsonOutput(res as unknown as Record<string, unknown>));
        } else {
          streams.stdout.write(
            `Wake (${res.strategyUsed}) -> ${res.verificationLevel}${res.executedCommand ? ` [${res.executedCommand}]` : ""}\n`,
          );
          for (const w of res.warnings) {
            streams.stderr.write(`Notice: ${w}\n`);
          }
        }
      },
    );
}
