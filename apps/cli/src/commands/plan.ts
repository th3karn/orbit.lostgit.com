import readline from "node:readline/promises";
import type { Command } from "commander";
import Table from "cli-table3";
import pc from "picocolors";
import { applyStoredPlanById, cancelStoredPlan, withOrbitStore } from "@orbit/core";
import { formatBytes } from "@orbit/storage";
import { EXIT_CODES, type OrbitExitCode } from "../diagnostics/exit-codes.js";
import { formatJsonOutput } from "../formatters/json.js";
import { sanitizeTerminalText, shouldUseColor, type CliStreams } from "../presentation/terminal.js";

export function registerPlanCommand(
  program: Command,
  streams: CliStreams,
  setExitCode: (code: OrbitExitCode) => void,
  signal?: AbortSignal,
): void {
  const planCmd = program
    .command("plan")
    .description("List, inspect, apply, or cancel immutable Orbit cleanup/hibernation plans");

  planCmd
    .command("list")
    .description("List stored cleanup and hibernation plans")
    .option("--json", "Output JSON", false)
    .option("--index-path <path>", "Custom SQLite index path")
    .option("--no-color", "Disable ANSI terminal colors")
    .action(async (opts: { json?: boolean; indexPath?: string; color: boolean }) => {
      const plans = await withOrbitStore(
        opts.indexPath ?? process.env.ORBIT_INDEX_PATH,
        async (store) => store.phase3.listCleanupPlans(50),
      );
      if (opts.json) {
        streams.stdout.write(formatJsonOutput({ plans }));
        return;
      }
      const useColor = shouldUseColor(streams.isStdoutTty, opts.color === false);
      const c = pc.createColors(useColor);
      if (plans.length === 0) {
        streams.stdout.write(`${c.dim("No cleanup plans saved yet.")}\n`);
        return;
      }
      const tbl = new Table({
        head: [
          c.bold("Plan ID"),
          c.bold("Type"),
          c.bold("Status"),
          c.bold("Strategy"),
          c.bold("Eligible Size"),
        ],
        style: { head: [], border: useColor ? ["gray"] : [], compact: true },
      });
      for (const p of plans) {
        tbl.push([
          p.planId,
          p.operationType,
          p.status,
          p.recoveryStrategy,
          formatBytes(BigInt(p.totalEligibleLogicalBytes)),
        ]);
      }
      streams.stdout.write(`${tbl.toString()}\n`);
    });

  planCmd
    .command("show")
    .description("Inspect full candidate details of a stored cleanup plan")
    .argument("<planId>", "Stored plan identifier")
    .option("--json", "Output JSON", false)
    .option("--index-path <path>", "Custom SQLite index path")
    .action(async (planId: string, opts: { json?: boolean; indexPath?: string }) => {
      const plan = await withOrbitStore(
        opts.indexPath ?? process.env.ORBIT_INDEX_PATH,
        async (store) => store.phase3.getCleanupPlan(planId),
      );
      if (!plan) {
        streams.stderr.write(`Plan not found: ${planId}\n`);
        setExitCode(EXIT_CODES.FAILURE);
        return;
      }
      if (opts.json) {
        streams.stdout.write(formatJsonOutput(plan as unknown as Record<string, unknown>));
      } else {
        streams.stdout.write(
          `Plan ${plan.planId} (${plan.status}) · strategy=${plan.recoveryStrategy} · candidates=${plan.candidates.length} · expires=${plan.expiresAt}\n`,
        );
        for (const c of plan.candidates) {
          streams.stdout.write(
            `  [ELIGIBLE] ${sanitizeTerminalText(c.projectName)}/${sanitizeTerminalText(c.relativePath)} (${formatBytes(BigInt(c.logicalBytes))})\n`,
          );
        }
        for (const e of plan.excludedCandidates) {
          streams.stdout.write(
            `  [EXCLUDED:${e.risk}] ${sanitizeTerminalText(e.projectName)}/${sanitizeTerminalText(e.relativePath)} — ${e.blockedReason ?? ""}\n`,
          );
        }
      }
    });

  planCmd
    .command("apply")
    .description("Execute an authorized cleanup/hibernation plan after verifying freshness")
    .argument("<planId>", "Plan identifier")
    .option("--confirm <planId>", "Explicitly confirm exact plan ID for non-interactive execution")
    .option("--ack-permanent", "Explicitly confirm irreversible permanent deletion", false)
    .option("--quarantine-dir <path>", "Same-volume quarantine base override")
    .option("--json", "Output execution result JSON", false)
    .option("--index-path <path>", "Custom SQLite index path")
    .action(
      async (
        planId: string,
        opts: {
          confirm?: string;
          ackPermanent?: boolean;
          quarantineDir?: string;
          json?: boolean;
          indexPath?: string;
        },
      ) => {
        const indexPath = opts.indexPath ?? process.env.ORBIT_INDEX_PATH;
        let confirmId = opts.confirm ?? "";

        if (!confirmId && streams.isStdoutTty && process.stdin.isTTY && !opts.json) {
          const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
          try {
            confirmId = (
              await rl.question(`Type exact plan ID (${planId}) to authorize execution: `)
            ).trim();
          } finally {
            rl.close();
          }
        }

        if (confirmId !== planId) {
          streams.stderr.write(
            `Authorization required: pass \`--confirm ${planId}\` explicitly (generic --yes is disallowed).\n`,
          );
          setExitCode(EXIT_CODES.AUTHORIZATION_REQUIRED);
          return;
        }

        const res = await applyStoredPlanById({
          planId,
          confirmPlanId: confirmId,
          indexPath,
          permanentDeletionAcknowledged: Boolean(opts.ackPermanent),
          quarantineBaseOverride: opts.quarantineDir,
          signal,
        });

        if (opts.json) {
          streams.stdout.write(formatJsonOutput(res as unknown as Record<string, unknown>));
        } else {
          streams.stdout.write(
            `Plan ${res.planId} finished (${res.status}) · logical removed=${formatBytes(BigInt(res.totalLogicalRemovedBytes))} · quarantined=${formatBytes(BigInt(res.totalQuarantinedBytes))} · purged=${formatBytes(BigInt(res.totalPermanentlyPurgedBytes))}\n`,
          );
        }

        if (res.status === "PARTIALLY_COMPLETED") {
          setExitCode(EXIT_CODES.PARTIAL_FAILURE);
        } else if (res.status === "FAILED") {
          setExitCode(EXIT_CODES.FAILURE);
        }
      },
    );

  planCmd
    .command("cancel")
    .description("Cancel a stored cleanup or hibernation plan")
    .argument("<planId>", "Plan identifier")
    .option("--json", "Output JSON", false)
    .option("--index-path <path>", "Custom SQLite index path")
    .action(async (planId: string, opts: { json?: boolean; indexPath?: string }) => {
      const cancelled = await withOrbitStore(
        opts.indexPath ?? process.env.ORBIT_INDEX_PATH,
        (store) => cancelStoredPlan(store, planId),
      );
      if (opts.json) {
        streams.stdout.write(formatJsonOutput(cancelled as unknown as Record<string, unknown>));
      } else {
        streams.stdout.write(`Plan ${cancelled.planId} marked ${cancelled.status}.\n`);
      }
    });
}
