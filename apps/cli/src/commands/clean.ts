import path from "node:path";
import type { Command } from "commander";
import Table from "cli-table3";
import pc from "picocolors";
import { planSafeCleanupForPath } from "@orbit/core";
import { formatBytes } from "@orbit/storage";
import { EXIT_CODES, type OrbitExitCode } from "../diagnostics/exit-codes.js";
import { formatJsonOutput } from "../formatters/json.js";
import { sanitizeTerminalText, shouldUseColor, type CliStreams } from "../presentation/terminal.js";

export function registerCleanCommand(
  program: Command,
  streams: CliStreams,
  setExitCode: (code: OrbitExitCode) => void,
): void {
  program
    .command("clean")
    .description("Create and preview a safe read-only cleanup plan (defaults to dry-run)")
    .argument("[path]", "Project or workspace directory", ".")
    .option("--dry-run", "Preview candidates without modifying files (always default)", true)
    .option("--caches", "Include eligible framework and bundler caches", false)
    .option("--dependencies", "Include eligible dependency directories (node_modules)", false)
    .option(
      "--build-outputs",
      "Include verified build output directories (dist/build/.next)",
      false,
    )
    .option("--permanent", "Plan explicit permanent purge instead of quarantine", false)
    .option("--json", "Output immutable cleanup plan JSON", false)
    .option("--index-path <path>", "Custom SQLite index path")
    .option("--no-color", "Disable ANSI terminal colors")
    .action(
      async (
        targetArg: string,
        opts: {
          caches?: boolean;
          dependencies?: boolean;
          buildOutputs?: boolean;
          permanent?: boolean;
          json?: boolean;
          indexPath?: string;
          color: boolean;
        },
      ) => {
        const targetPath = path.resolve(streams.cwd, targetArg);
        const indexPath = opts.indexPath ?? process.env.ORBIT_INDEX_PATH;

        // If neither --caches nor --dependencies specified, include caches safely by default
        const explicitFlags = Boolean(opts.caches || opts.dependencies || opts.buildOutputs);
        const includeCaches = explicitFlags ? Boolean(opts.caches) : true;
        const includeDependencies = explicitFlags ? Boolean(opts.dependencies) : false;

        const plan = await planSafeCleanupForPath({
          targetPath,
          indexPath,
          recoveryStrategy: opts.permanent ? "permanent-delete" : undefined,
          options: {
            includeCaches,
            includeDependencies,
            includeBuildOutputs: Boolean(opts.buildOutputs),
          },
        });

        if (opts.json) {
          streams.stdout.write(formatJsonOutput(plan as unknown as Record<string, unknown>));
        } else {
          const useColor = shouldUseColor(streams.isStdoutTty, opts.color === false);
          const c = pc.createColors(useColor);
          const lines: string[] = [
            `${c.bold("Orbit Cleanup Plan (DRY-RUN PREVIEW)")} ${c.dim("·")} ${plan.planId}`,
            `Strategy: ${plan.recoveryStrategy} · Eligible: ${plan.candidates.length} · Excluded: ${plan.excludedCandidates.length} · Total Eligible Logical: ${formatBytes(BigInt(plan.totalEligibleLogicalBytes))}`,
          ];
          if (plan.candidates.length > 0) {
            const tbl = new Table({
              head: [
                c.bold("Project"),
                c.bold("Path"),
                c.bold("Category"),
                c.bold("Risk"),
                c.bold("Logical Size"),
              ],
              style: { head: [], border: useColor ? ["gray"] : [], compact: true },
            });
            for (const cand of plan.candidates) {
              tbl.push([
                sanitizeTerminalText(cand.projectName),
                sanitizeTerminalText(cand.relativePath),
                cand.category,
                cand.risk,
                formatBytes(BigInt(cand.logicalBytes)),
              ]);
            }
            lines.push(tbl.toString());
          }
          lines.push(`To inspect: orbit plan show ${plan.planId}`);
          lines.push(
            `To execute explicitly: orbit plan apply ${plan.planId} --confirm ${plan.planId}${plan.recoveryStrategy === "permanent-delete" ? " --ack-permanent" : ""}`,
          );
          streams.stdout.write(`${lines.join("\n")}\n`);
        }

        if (
          plan.candidates.length === 0 &&
          plan.excludedCandidates.some((e) => e.risk === "PROTECTED")
        ) {
          setExitCode(EXIT_CODES.PROTECTED_PROJECT);
        }
      },
    );
}
