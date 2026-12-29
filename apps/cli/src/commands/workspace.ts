import type { Command } from "commander";
import {
  APPROVED_RUNTIME_TEMPLATES,
  DEFAULT_RESOURCE_PROFILES,
  resolveCloudDeploymentConfig,
} from "@orbit/cloud-contracts";
import { EXIT_CODES, type OrbitExitCode } from "../diagnostics/exit-codes.js";
import type { CliStreams } from "../presentation/terminal.js";

function emitUnavailable(
  streams: CliStreams,
  setExitCode: (code: OrbitExitCode) => void,
  opts: { json?: boolean; quiet?: boolean },
  command: string,
): void {
  const cfg = resolveCloudDeploymentConfig(process.env);
  const payload = {
    command,
    ok: false,
    code: "SERVICE_UNAVAILABLE",
    deploymentMode: cfg.mode,
    message:
      "Cloud workspace execution requires configured Supabase Auth, migration 0008, and an active trusted runtime worker. Local Orbit CLI commands remain 100% available offline.",
  };
  if (opts.json) {
    streams.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
  } else if (!opts.quiet) {
    streams.stderr.write(`Cloud (${payload.code}): ${payload.message}\n`);
  }
  setExitCode(EXIT_CODES.FAILURE);
}

export function registerWorkspaceAndCloudCommands(
  program: Command,
  streams: CliStreams,
  setExitCode: (code: OrbitExitCode) => void,
): void {
  const ws = program
    .command("workspace")
    .description("Optional cloud workspace lifecycle commands (never required for local usage)");

  for (const [name, desc] of [
    ["list", "List cloud workspaces"],
    ["create", "Create a cloud workspace (supports --dry-run)"],
    ["show <workspaceId>", "Show workspace metadata"],
    ["start <workspaceId>", "Request workspace start"],
    ["stop <workspaceId>", "Request workspace stop"],
    ["restart <workspaceId>", "Request workspace restart"],
    ["sleep <workspaceId>", "Sleep an inactive cloud workspace"],
    ["resume <workspaceId>", "Resume a sleeping cloud workspace"],
    ["status <workspaceId>", "Inspect desired and observed workspace state"],
    ["usage <workspaceId>", "Display evidence-based resource usage samples"],
    ["snapshots <workspaceId>", "List workspace snapshots"],
    ["operations <workspaceId>", "List workspace operation journal"],
    ["delete <workspaceId>", "Plan or confirm workspace deletion"],
  ] as const) {
    ws.command(name)
      .description(desc)
      .option("--dry-run", "Preview without executing")
      .option("--json", "Output JSON")
      .option("--quiet", "Suppress informational output")
      .action((...args: unknown[]) => {
        const opts = (args.find((a) => typeof a === "object" && a !== null && !("commands" in a)) ??
          {}) as { json?: boolean; quiet?: boolean };
        emitUnavailable(streams, setExitCode, opts, `workspace ${name.split(" ")[0]}`);
      });
  }

  const rt = program
    .command("runtime")
    .description("Inspect approved cloud runtime templates and profiles");
  rt.command("templates")
    .description("List approved Phase 10 runtime templates")
    .option("--json", "Output JSON")
    .action((opts: { json?: boolean }) => {
      if (opts.json) {
        streams.stdout.write(`${JSON.stringify(APPROVED_RUNTIME_TEMPLATES, null, 2)}\n`);
        return;
      }
      for (const t of APPROVED_RUNTIME_TEMPLATES) {
        streams.stdout.write(
          `${t.id.padEnd(24)} v${t.version}  ${t.supported ? "supported" : "review-required"}  min=${t.minimumProfile}\n`,
        );
      }
    });

  rt.command("profiles")
    .description("List configurable development resource profiles (not pricing plans)")
    .option("--json", "Output JSON")
    .action((opts: { json?: boolean }) => {
      if (opts.json) {
        streams.stdout.write(`${JSON.stringify(DEFAULT_RESOURCE_PROFILES, null, 2)}\n`);
        return;
      }
      for (const p of DEFAULT_RESOURCE_PROFILES) {
        streams.stdout.write(
          `${p.id.padEnd(14)} ${p.vcpu} vCPU  ${p.memoryMiB} MiB  ${p.persistentStorageGiB} GiB  idle=${p.idleTimeoutMinutes}m\n`,
        );
      }
    });

  const cloud = program
    .command("cloud")
    .description("Inspect cloud control-plane and deployment mode status");
  cloud
    .command("status")
    .description("Display current cloud deployment mode and configuration status")
    .option("--json", "Output JSON")
    .action((opts: { json?: boolean }) => {
      const cfg = resolveCloudDeploymentConfig(process.env);
      if (opts.json) {
        streams.stdout.write(`${JSON.stringify(cfg, null, 2)}\n`);
        return;
      }
      streams.stdout.write(`Deployment Mode  : ${cfg.mode}\n`);
      streams.stdout.write(`Runtime Provider : ${cfg.provider}\n`);
      streams.stdout.write(
        `Object Storage   : ${cfg.objectStorageConfigured ? "CONFIGURED" : "NOT_CONFIGURED"}\n`,
      );
      streams.stdout.write(
        `Preview Origin   : ${cfg.previewBaseDomainConfigured ? "CONFIGURED" : "NOT_CONFIGURED"}\n`,
      );
    });

  cloud
    .command("doctor")
    .description("Check cloud workspace prerequisites honestly without installing system software")
    .action(() => {
      const cfg = resolveCloudDeploymentConfig(process.env);
      streams.stdout.write(`Orbit Cloud Doctor\n`);
      streams.stdout.write(`  Deployment Mode : ${cfg.mode}\n`);
      streams.stdout.write(
        `  Multi-Tenant    : DISABLED (requires verified gVisor/microVM + enforced quotas)\n`,
      );
      streams.stdout.write(`  Local CLI       : AVAILABLE OFFLINE\n`);
    });
}
