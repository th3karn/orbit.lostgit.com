import type { Command } from "commander";
import { reconcileInterruptedOperations, withOrbitStore } from "@orbit/core";
import { EXIT_CODES, type OrbitExitCode } from "../diagnostics/exit-codes.js";
import { formatJsonOutput } from "../formatters/json.js";
import { sanitizeTerminalText, type CliStreams } from "../presentation/terminal.js";

export function registerOperationsCommand(
  program: Command,
  streams: CliStreams,
  setExitCode: (code: OrbitExitCode) => void,
): void {
  const ops = program
    .command("operations")
    .description(
      "Inspect persistent mutation journals, incomplete runs, and recovery reconciliation",
    );

  ops
    .command("list")
    .description("List recent operation journal entries")
    .option("--json", "Output JSON", false)
    .option("--index-path <path>", "Custom SQLite index path")
    .action(async (opts: { json?: boolean; indexPath?: string }) => {
      const records = await withOrbitStore(
        opts.indexPath ?? process.env.ORBIT_INDEX_PATH,
        async (store) => store.phase3.listOperationJournals(50),
      );
      if (opts.json) {
        streams.stdout.write(formatJsonOutput({ operations: records }));
        return;
      }
      if (records.length === 0) {
        streams.stdout.write("No operations recorded yet.\n");
        return;
      }
      for (const op of records) {
        streams.stdout.write(
          `${op.operationId} [${op.status}] ${op.operationType} -> ${sanitizeTerminalText(op.sourcePath)}\n`,
        );
      }
    });

  ops
    .command("pending")
    .description("List incomplete or recovery-required operations")
    .option("--json", "Output JSON", false)
    .option("--index-path <path>", "Custom SQLite index path")
    .action(async (opts: { json?: boolean; indexPath?: string }) => {
      const records = await withOrbitStore(
        opts.indexPath ?? process.env.ORBIT_INDEX_PATH,
        async (store) => store.phase3.listIncompleteOperationJournals(),
      );
      if (opts.json) {
        streams.stdout.write(formatJsonOutput({ pending: records }));
      } else {
        for (const op of records) {
          streams.stdout.write(
            `[PENDING:${op.status}] ${op.operationId} ${op.operationType} (${sanitizeTerminalText(op.sourcePath)})\n`,
          );
        }
        if (records.length === 0) {
          streams.stdout.write("No pending or interrupted operations.\n");
        }
      }
      if (records.length > 0) {
        setExitCode(EXIT_CODES.RECOVERY_REQUIRED);
      }
    });

  ops
    .command("show")
    .description("Inspect full journal details for one operation")
    .argument("<operationId>", "Operation identifier")
    .option("--json", "Output JSON", false)
    .option("--index-path <path>", "Custom SQLite index path")
    .action(async (opId: string, opts: { json?: boolean; indexPath?: string }) => {
      const rec = await withOrbitStore(
        opts.indexPath ?? process.env.ORBIT_INDEX_PATH,
        async (store) => store.phase3.getOperationJournal(opId),
      );
      if (!rec) {
        streams.stderr.write(`Operation not found: ${opId}\n`);
        setExitCode(EXIT_CODES.FAILURE);
        return;
      }
      if (opts.json) {
        streams.stdout.write(formatJsonOutput(rec as unknown as Record<string, unknown>));
      } else {
        streams.stdout.write(
          `${rec.operationId}: ${rec.operationType} [${rec.status}] started=${rec.startedAt}\n`,
        );
      }
    });

  ops
    .command("reconcile")
    .description("Reconcile incomplete journal records against live filesystem evidence")
    .option("--json", "Output JSON", false)
    .option("--index-path <path>", "Custom SQLite index path")
    .action(async (opts: { json?: boolean; indexPath?: string }) => {
      const findings = await withOrbitStore(
        opts.indexPath ?? process.env.ORBIT_INDEX_PATH,
        (store) => reconcileInterruptedOperations(store),
      );
      if (opts.json) {
        streams.stdout.write(formatJsonOutput({ reconciled: findings }));
      } else {
        streams.stdout.write(`Reconciled ${findings.length} incomplete operation(s).\n`);
      }
    });
}
