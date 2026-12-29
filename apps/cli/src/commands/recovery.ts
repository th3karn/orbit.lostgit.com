import type { Command } from "commander";
import Table from "cli-table3";
import pc from "picocolors";
import {
  purgeQuarantineEntry,
  restoreQuarantineEntry,
  summarizeQuarantineTotals,
  withOrbitStore,
} from "@orbit/core";
import { formatBytes } from "@orbit/storage";
import { EXIT_CODES, type OrbitExitCode } from "../diagnostics/exit-codes.js";
import { formatJsonOutput } from "../formatters/json.js";
import { sanitizeTerminalText, shouldUseColor, type CliStreams } from "../presentation/terminal.js";

export function registerRecoveryCommand(
  program: Command,
  streams: CliStreams,
  setExitCode: (code: OrbitExitCode) => void,
): void {
  const rec = program
    .command("recovery")
    .description("List, inspect, restore, or explicitly purge Orbit-quarantined entries");

  rec
    .command("list")
    .description("List quarantined entries and recovery availability")
    .option("--json", "Output JSON", false)
    .option("--index-path <path>", "Custom SQLite index path")
    .option("--no-color", "Disable ANSI terminal colors")
    .action(async (opts: { json?: boolean; indexPath?: string; color: boolean }) => {
      const entries = await withOrbitStore(
        opts.indexPath ?? process.env.ORBIT_INDEX_PATH,
        async (store) => store.phase3.listQuarantineEntries(),
      );
      const summary = summarizeQuarantineTotals(entries);
      if (opts.json) {
        streams.stdout.write(formatJsonOutput({ summary, entries }));
        return;
      }
      const useColor = shouldUseColor(streams.isStdoutTty, opts.color === false);
      const c = pc.createColors(useColor);
      if (entries.length === 0) {
        streams.stdout.write(`${c.dim("No quarantine entries recorded.")}\n`);
        return;
      }
      const tbl = new Table({
        head: [
          c.bold("Quarantine ID"),
          c.bold("Project"),
          c.bold("Path"),
          c.bold("Size"),
          c.bold("Status"),
        ],
        style: { head: [], border: useColor ? ["gray"] : [], compact: true },
      });
      for (const e of entries) {
        tbl.push([
          e.quarantineId,
          sanitizeTerminalText(e.projectName),
          sanitizeTerminalText(e.originalRelativePath),
          formatBytes(BigInt(e.logicalBytes)),
          e.status,
        ]);
      }
      streams.stdout.write(
        `${tbl.toString()}\nActive quarantined bytes (not yet freed physically): ${formatBytes(BigInt(summary.quarantinedBytes))}\n`,
      );
    });

  rec
    .command("inspect")
    .description("Inspect metadata for a specific quarantine ID or operation ID")
    .argument("<operationOrQuarantineId>", "Quarantine or operation identifier")
    .option("--json", "Output JSON", false)
    .option("--index-path <path>", "Custom SQLite index path")
    .action(async (id: string, opts: { json?: boolean; indexPath?: string }) => {
      const entry = await withOrbitStore(
        opts.indexPath ?? process.env.ORBIT_INDEX_PATH,
        async (store) => store.phase3.getQuarantineEntry(id),
      );
      if (!entry) {
        streams.stderr.write(`Quarantine entry not found: ${id}\n`);
        setExitCode(EXIT_CODES.FAILURE);
        return;
      }
      if (opts.json) {
        streams.stdout.write(formatJsonOutput(entry as unknown as Record<string, unknown>));
      } else {
        streams.stdout.write(
          [
            `Quarantine: ${entry.quarantineId} (status: ${entry.status})`,
            `Operation: ${entry.operationId} · Project: ${sanitizeTerminalText(entry.projectName)}`,
            `Original: ${sanitizeTerminalText(entry.originalTargetPath)}`,
            `Payload: ${sanitizeTerminalText(entry.quarantinePath)}`,
            `Logical Size: ${formatBytes(BigInt(entry.logicalBytes))}`,
          ].join("\n") + "\n",
        );
      }
    });

  rec
    .command("restore")
    .description("Restore a quarantined directory back to its verified original location")
    .argument("<operationOrQuarantineId>", "Quarantine or operation identifier")
    .option("--json", "Output JSON", false)
    .option("--index-path <path>", "Custom SQLite index path")
    .action(async (id: string, opts: { json?: boolean; indexPath?: string }) => {
      const restored = await withOrbitStore(
        opts.indexPath ?? process.env.ORBIT_INDEX_PATH,
        (store) => restoreQuarantineEntry(store, id),
      );
      if (opts.json) {
        streams.stdout.write(formatJsonOutput(restored as unknown as Record<string, unknown>));
      } else {
        streams.stdout.write(
          `Restored ${sanitizeTerminalText(restored.originalRelativePath)} to ${sanitizeTerminalText(restored.originalTargetPath)}.\n`,
        );
      }
    });

  rec
    .command("purge")
    .description("Permanently and irreversibly delete an Orbit-owned quarantine entry")
    .argument("<operationOrQuarantineId>", "Quarantine or operation identifier")
    .option(
      "--confirm-purge <operationOrQuarantineId>",
      "Explicitly confirm irreversible deletion by repeating the ID",
    )
    .option("--quarantine-dir <path>", "Explicit quarantine base override")
    .option("--json", "Output JSON", false)
    .option("--index-path <path>", "Custom SQLite index path")
    .action(
      async (
        id: string,
        opts: {
          confirmPurge?: string;
          quarantineDir?: string;
          json?: boolean;
          indexPath?: string;
        },
      ) => {
        if (opts.confirmPurge !== id) {
          streams.stderr.write(
            `Permanent purge requires explicit confirmation: pass \`--confirm-purge ${id}\` (irreversible).\n`,
          );
          setExitCode(EXIT_CODES.AUTHORIZATION_REQUIRED);
          return;
        }
        const res = await withOrbitStore(opts.indexPath ?? process.env.ORBIT_INDEX_PATH, (store) =>
          purgeQuarantineEntry(store, id, {
            confirmPermanentPurge: true,
            quarantineBaseOverride: opts.quarantineDir,
          }),
        );
        if (opts.json) {
          streams.stdout.write(formatJsonOutput(res as unknown as Record<string, unknown>));
        } else {
          streams.stdout.write(
            `Permanently purged ${res.entry.quarantineId} (${formatBytes(BigInt(res.measurement.permanentlyPurgedLogicalBytes))} logical).\n`,
          );
        }
      },
    );
}
