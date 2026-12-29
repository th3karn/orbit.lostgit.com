import type { Command } from "commander";
import { BUILD_FRAMEWORK_ADAPTERS } from "@orbit/build-contracts";
import { EXIT_CODES, type OrbitExitCode } from "../diagnostics/exit-codes.js";
import type { CliStreams } from "../presentation/terminal.js";

function emitBuildUnavailable(
  streams: CliStreams,
  setExitCode: (code: OrbitExitCode) => void,
  opts: { json?: boolean; quiet?: boolean },
  action: string,
): void {
  const payload = {
    command: action,
    ok: false,
    code: "SERVICE_UNAVAILABLE",
    message:
      "Remote build execution requires Supabase migration 0010, an active isolated build worker, and configured artifact storage. Run `pnpm test:builds` for local two-worker distributed cache verification.",
  };
  if (opts.json) {
    streams.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
  } else if (!opts.quiet) {
    streams.stderr.write(`Build (${payload.code}): ${payload.message}\n`);
  }
  setExitCode(EXIT_CODES.FAILURE);
}

export function registerBuildAndCacheCommands(
  program: Command,
  streams: CliStreams,
  setExitCode: (code: OrbitExitCode) => void,
): void {
  const build = program
    .command("build")
    .description(
      "Optional remote build orchestration commands (never required for local CLI commands)",
    );

  build
    .command("plan")
    .description("Inspect supported framework build adapters and cache eligibility (dry-run)")
    .option(
      "--target <framework>",
      "Framework target (typescript|vite|nextjs|express|mern|turborepo)",
      "typescript",
    )
    .option("--json", "Output JSON")
    .action((opts: { target: string; json?: boolean }) => {
      const adapter =
        BUILD_FRAMEWORK_ADAPTERS[opts.target as keyof typeof BUILD_FRAMEWORK_ADAPTERS] ?? null;
      if (!adapter) {
        streams.stderr.write(`Unknown build target: ${opts.target}\n`);
        setExitCode(EXIT_CODES.INVALID_ARGS);
        return;
      }
      if (opts.json) {
        streams.stdout.write(`${JSON.stringify({ dryRun: true, adapter }, null, 2)}\n`);
        return;
      }
      streams.stdout.write(`Build Plan (dry-run): ${adapter.framework}\n`);
      streams.stdout.write(`  Declared outputs : ${adapter.defaultOutputPaths.join(", ")}\n`);
      streams.stdout.write(
        `  Framework cache  : ${adapter.frameworkCachePaths.length > 0 ? adapter.frameworkCachePaths.join(", ") : "none"}\n`,
      );
      streams.stdout.write(`  Notes            : ${adapter.notes}\n`);
    });

  for (const [name, desc] of [
    ["run", "Submit a remote build request"],
    ["list", "List remote build history"],
    ["show <buildId>", "Show remote build details and task outcomes"],
    ["logs <buildId>", "Inspect redacted remote build logs"],
    ["cancel <buildId>", "Cancel a queued or running build"],
    ["retry <buildId>", "Retry a build from its original snapshot"],
    ["artifacts <buildId>", "List verified downloadable artifacts for a build"],
  ] as const) {
    build
      .command(name)
      .description(desc)
      .option("--workspace <workspaceId>", "Target workspace identifier")
      .option("--target <framework>", "Target framework")
      .option("--dry-run", "Preview without executing")
      .option("--wait", "Wait for completion")
      .option("--no-cache", "Bypass all build cache layers")
      .option("--follow", "Stream logs until completion")
      .option("--json", "Output JSON")
      .option("--quiet", "Suppress informational output")
      .action((...args: unknown[]) => {
        const opts = (args.find((a) => typeof a === "object" && a !== null && !("commands" in a)) ??
          {}) as { json?: boolean; quiet?: boolean };
        emitBuildUnavailable(streams, setExitCode, opts, `build ${name.split(" ")[0]}`);
      });
  }

  const cache = program
    .command("cache")
    .description("Inspect distributed build cache layer diagnostics");
  cache
    .command("stats")
    .description("Show build cache layer statistics")
    .option("--workspace <workspaceId>", "Workspace identifier")
    .option("--json", "Output JSON")
    .action((opts: { json?: boolean }) => {
      const payload = {
        layers: {
          dependencies: "UNAVAILABLE",
          frameworkCache: "UNAVAILABLE",
          taskOutputs: "UNAVAILABLE",
        },
        note: "No live remote build cache configured. Run `pnpm test:build-cache` for isolated two-worker cache verification.",
      };
      if (opts.json) {
        streams.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
        return;
      }
      streams.stdout.write(`Orbit Build Cache Stats\n`);
      streams.stdout.write(`  L1 Dependency Cache  : UNAVAILABLE\n`);
      streams.stdout.write(`  L2 Framework Cache   : UNAVAILABLE\n`);
      streams.stdout.write(`  L3 Task Output Cache : UNAVAILABLE\n`);
      streams.stdout.write(`${payload.note}\n`);
    });
}
