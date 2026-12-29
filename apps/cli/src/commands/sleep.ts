import path from "node:path";
import type { Command } from "commander";
import pc from "picocolors";
import { sleepProjectDryRunOrApply } from "@orbit/core";
import { formatBytes } from "@orbit/storage";
import { type HibernationMode } from "@orbit/types";
import { type OrbitExitCode } from "../diagnostics/exit-codes.js";
import { formatJsonOutput } from "../formatters/json.js";
import { shouldUseColor, type CliStreams } from "../presentation/terminal.js";

export function registerSleepCommand(
  program: Command,
  streams: CliStreams,
  _setExitCode: (code: OrbitExitCode) => void,
  signal?: AbortSignal,
): void {
  program
    .command("sleep")
    .description("Preview or prepare project dependency hibernation (dry-run by default)")
    .argument("[path]", "Project directory", ".")
    .option("--dry-run", "Generate hibernation preview without modifying files", true)
    .option("--dependencies-only", "Hibernate installed dependencies (node_modules) only", false)
    .option("--caches-only", "Hibernate eligible framework caches only", false)
    .option("--apply <planId>", "Execute previously generated plan ID with exact confirmation")
    .option("--permanent", "Use explicit permanent purge instead of quarantine", false)
    .option("--ack-permanent", "Acknowledge irreversible permanent removal", false)
    .option("--ack-workspace", "Acknowledge workspace member scope when hibernating root", false)
    .option("--quarantine-dir <path>", "Explicit same-volume quarantine base override")
    .option("--json", "Output hibernation plan/result JSON", false)
    .option("--index-path <path>", "Custom SQLite index path")
    .option("--no-color", "Disable ANSI terminal colors")
    .action(
      async (
        targetArg: string,
        opts: {
          dependenciesOnly?: boolean;
          cachesOnly?: boolean;
          apply?: string;
          permanent?: boolean;
          ackPermanent?: boolean;
          ackWorkspace?: boolean;
          quarantineDir?: string;
          json?: boolean;
          indexPath?: string;
          color: boolean;
        },
      ) => {
        const targetPath = path.resolve(streams.cwd, targetArg);
        const mode: HibernationMode = opts.dependenciesOnly
          ? "DEPENDENCIES_ONLY"
          : opts.cachesOnly
            ? "CACHES_ONLY"
            : "STANDARD";

        const res = await sleepProjectDryRunOrApply({
          targetPath,
          mode,
          recoveryStrategy: opts.permanent ? "permanent-delete" : undefined,
          applyConfirmPlanId: opts.apply,
          permanentAck: Boolean(opts.ackPermanent),
          workspaceMembersAck: Boolean(opts.ackWorkspace),
          indexPath: opts.indexPath ?? process.env.ORBIT_INDEX_PATH,
          quarantineBaseOverride: opts.quarantineDir,
          signal,
        });

        if (opts.json) {
          streams.stdout.write(formatJsonOutput(res as unknown as Record<string, unknown>));
          return;
        }

        const useColor = shouldUseColor(streams.isStdoutTty, opts.color === false);
        const c = pc.createColors(useColor);
        if (res.dryRun) {
          streams.stdout.write(
            [
              `${c.bold("Orbit Hibernation Preview (DRY-RUN)")} · Plan ${res.plan.planId}`,
              `Mode: ${mode} · Strategy: ${res.plan.recoveryStrategy}`,
              `Eligible Candidates: ${res.plan.candidates.length} (${formatBytes(BigInt(res.plan.totalEligibleLogicalBytes))}) · Excluded: ${res.plan.excludedCandidates.length}`,
              res.affectedWorkspaceMembers.length > 0
                ? `Affected workspace members: ${res.affectedWorkspaceMembers.join(", ")}`
                : "",
              `To execute: orbit plan apply ${res.plan.planId} --confirm ${res.plan.planId}`,
            ]
              .filter(Boolean)
              .join("\n") + "\n",
          );
        } else {
          streams.stdout.write(
            `${c.green("Hibernation complete:")} state=${res.result.finalState} · manifest=${res.result.manifest.manifestId} · removed logical=${formatBytes(BigInt(res.result.execution.totalLogicalRemovedBytes))}\n`,
          );
        }
      },
    );
}
