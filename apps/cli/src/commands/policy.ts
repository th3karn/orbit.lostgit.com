import type { Command } from "commander";
import { getActiveMaintenancePolicy, listMaintenancePolicies, withOrbitStore } from "@orbit/core";
import { type OrbitExitCode } from "../diagnostics/exit-codes.js";
import { formatJsonOutput } from "../formatters/json.js";
import { type CliStreams } from "../presentation/terminal.js";

export function registerPolicyCommand(
  program: Command,
  streams: CliStreams,
  _setExitCode: (code: OrbitExitCode) => void,
): void {
  const pol = program.command("policy").description("Inspect Orbit maintenance policies");

  pol
    .command("list")
    .description("List stored maintenance policies")
    .option("--json", "Output JSON", false)
    .option("--index-path <path>", "Custom SQLite index path")
    .action(async (opts: { json?: boolean; indexPath?: string }) => {
      const policies = await withOrbitStore(
        opts.indexPath ?? process.env.ORBIT_INDEX_PATH,
        async (store) => listMaintenancePolicies(store),
      );
      if (opts.json) {
        streams.stdout.write(formatJsonOutput({ policies }));
      } else {
        for (const p of policies) {
          streams.stdout.write(
            `- ${p.policyId}: ${p.name} (strategy=${p.defaultStrategy}, retention=${p.quarantineRetentionDays}d, schedule=${p.scheduleInterval})\n`,
          );
        }
      }
    });

  pol
    .command("show")
    .description("Inspect active maintenance policy")
    .argument("[policyId]", "Policy identifier", "default")
    .option("--json", "Output JSON", false)
    .option("--index-path <path>", "Custom SQLite index path")
    .action(async (policyId: string, opts: { json?: boolean; indexPath?: string }) => {
      const policy = await withOrbitStore(
        opts.indexPath ?? process.env.ORBIT_INDEX_PATH,
        async (store) => getActiveMaintenancePolicy(store, policyId),
      );
      if (opts.json) {
        streams.stdout.write(formatJsonOutput(policy as unknown as Record<string, unknown>));
      } else {
        streams.stdout.write(`${JSON.stringify(policy, null, 2)}\n`);
      }
    });
}
