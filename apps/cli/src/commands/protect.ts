import path from "node:path";
import type { Command } from "commander";
import { protectProjectOrPath, unprotectProjectOrPath, withOrbitStore } from "@orbit/core";
import { PROTECTION_SCOPES, type ProtectionScope } from "@orbit/types";
import { EXIT_CODES, type OrbitExitCode } from "../diagnostics/exit-codes.js";
import { formatJsonOutput } from "../formatters/json.js";
import { sanitizeTerminalText, type CliStreams } from "../presentation/terminal.js";

export function registerProtectCommands(
  program: Command,
  streams: CliStreams,
  setExitCode: (code: OrbitExitCode) => void,
): void {
  program
    .command("protect")
    .description("Mark a project or subdirectory protected from cleanup and hibernation")
    .argument("[path]", "Project or directory path", ".")
    .option(
      "--scope <scope>",
      "full-project | dependencies | build-artifacts | directory",
      "full-project",
    )
    .option("--reason <reason>", "Protection reason", "Protected by user")
    .option("--json", "Output JSON", false)
    .option("--index-path <path>", "Custom SQLite index path")
    .action(
      async (
        targetArg: string,
        opts: { scope: string; reason: string; json?: boolean; indexPath?: string },
      ) => {
        if (!PROTECTION_SCOPES.includes(opts.scope as ProtectionScope)) {
          streams.stderr.write(`Invalid protection scope: ${opts.scope}\n`);
          setExitCode(EXIT_CODES.INVALID_ARGS);
          return;
        }
        const targetPath = path.resolve(streams.cwd, targetArg);
        const rec = await withOrbitStore(opts.indexPath ?? process.env.ORBIT_INDEX_PATH, (store) =>
          protectProjectOrPath(store, {
            targetPath,
            scope: opts.scope as ProtectionScope,
            reason: opts.reason,
            createdBy: "cli",
          }),
        );
        if (opts.json) {
          streams.stdout.write(formatJsonOutput(rec as unknown as Record<string, unknown>));
        } else {
          streams.stdout.write(
            `Protected ${sanitizeTerminalText(rec.canonicalPath)} (${rec.scope}).\n`,
          );
        }
      },
    );

  program
    .command("unprotect")
    .description("Remove explicit user protection rules from a project path")
    .argument("[path]", "Project or directory path", ".")
    .option("--json", "Output JSON", false)
    .option("--index-path <path>", "Custom SQLite index path")
    .action(async (targetArg: string, opts: { json?: boolean; indexPath?: string }) => {
      const targetPath = path.resolve(streams.cwd, targetArg);
      const res = await withOrbitStore(opts.indexPath ?? process.env.ORBIT_INDEX_PATH, (store) =>
        unprotectProjectOrPath(store, targetPath),
      );
      if (opts.json) {
        streams.stdout.write(formatJsonOutput(res as unknown as Record<string, unknown>));
      } else {
        streams.stdout.write(
          `Removed ${res.removedCount} protection rule(s) for ${sanitizeTerminalText(res.canonicalPath)}.\n`,
        );
      }
    });

  const protectedCmd = program.command("protected").description("Inspect protected project rules");
  protectedCmd
    .command("list")
    .description("List all protected projects and paths")
    .option("--json", "Output JSON", false)
    .option("--index-path <path>", "Custom SQLite index path")
    .action(async (opts: { json?: boolean; indexPath?: string }) => {
      const rules = await withOrbitStore(
        opts.indexPath ?? process.env.ORBIT_INDEX_PATH,
        async (store) => store.phase3.listProtections(),
      );
      if (opts.json) {
        streams.stdout.write(formatJsonOutput({ protections: rules }));
        return;
      }
      if (rules.length === 0) {
        streams.stdout.write("No protected project rules configured.\n");
        return;
      }
      for (const r of rules) {
        streams.stdout.write(
          `- [${r.scope}] ${sanitizeTerminalText(r.canonicalPath)} (${r.reason})\n`,
        );
      }
    });
}
