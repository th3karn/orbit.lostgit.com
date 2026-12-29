import { Command, CommanderError } from "commander";
import { ORBIT_BRAND } from "@orbit/config";
import { OrbitError } from "@orbit/types";
import { registerAnalyzeCommand } from "./commands/analyze.js";
import { registerAuthCommands } from "./commands/auth.js";
import { registerBuildAndCacheCommands } from "./commands/build.js";
import { registerCleanCommand } from "./commands/clean.js";
import { registerDepsCommand } from "./commands/deps.js";
import { registerDevCommand } from "./commands/dev.js";
import { registerDoctorCommand } from "./commands/doctor.js";
import { registerDuplicatesCommand } from "./commands/duplicates.js";
import { registerEngineCommand } from "./commands/engine.js";
import { registerGitHubCommands } from "./commands/github.js";
import { registerHistoryCommand } from "./commands/history.js";
import { registerIndexCommand } from "./commands/index-cmd.js";
import { registerInsightsCommand } from "./commands/insights.js";
import { registerOperationsCommand } from "./commands/operations.js";
import { registerPhase4Commands } from "./commands/phase4.js";
import { registerPlanCommand } from "./commands/plan.js";
import { registerPolicyCommand } from "./commands/policy.js";
import { registerProtectCommands } from "./commands/protect.js";
import { registerRecoveryCommand } from "./commands/recovery.js";
import { registerReportCommand } from "./commands/report.js";
import { registerScanCommand } from "./commands/scan.js";
import { registerScheduleCommand } from "./commands/schedule.js";
import { registerSleepCommand } from "./commands/sleep.js";
import { registerStatsCommand } from "./commands/stats.js";
import { registerStatusCommand } from "./commands/status.js";
import { registerStorageCommand } from "./commands/storage.js";
import { registerWakeCommand } from "./commands/wake.js";
import { registerWorkspaceAndCloudCommands } from "./commands/workspace.js";
import { EXIT_CODES, type OrbitExitCode } from "./diagnostics/exit-codes.js";
import type { CliStreams } from "./presentation/terminal.js";

export type { CliStreams } from "./presentation/terminal.js";
export { EXIT_CODES, type OrbitExitCode } from "./diagnostics/exit-codes.js";

export interface CliExecutionResult {
  exitCode: OrbitExitCode;
}

export function buildCliProgram(
  streams: CliStreams,
  signal?: AbortSignal,
): { program: Command; getExitCode: () => OrbitExitCode } {
  let exitCode: OrbitExitCode = EXIT_CODES.SUCCESS;
  const setExitCode = (code: OrbitExitCode) => {
    exitCode = code;
  };

  const program = new Command();

  program
    .name("orbit")
    .description(
      `${ORBIT_BRAND.name} by ${ORBIT_BRAND.organization} — ${ORBIT_BRAND.tagline}\nLocal project discovery, framework detection, and dependency storage analysis.`,
    )
    .version(ORBIT_BRAND.version, "-V, --version", "Display Orbit CLI version")
    .showHelpAfterError("(Run 'orbit --help' for usage)")
    .configureOutput({
      writeOut: (str) => streams.stdout.write(str),
      writeErr: (str) => streams.stderr.write(str),
    })
    .exitOverride();

  program.addHelpText(
    "after",
    [
      "",
      "Exit codes:",
      "  0 = Success · 1 = Failure · 2 = Invalid args · 3 = Partial failures · 10 = Authorization required · 11 = Unsafe candidate · 12 = Stale plan · 13 = Protected · 14 = Restoration blocked · 15 = Lock conflict · 16 = Recovery required · 130 = Interrupted",
      "",
      "Planned future commands (not yet available in Phase 05):",
      "  cloud, workspace, runtime",
      "",
    ].join("\n"),
  );

  registerScanCommand(program, streams, setExitCode, signal);
  registerStatsCommand(program, streams, setExitCode, signal);
  registerDoctorCommand(program, streams);
  registerAnalyzeCommand(program, streams, setExitCode, signal);
  registerDuplicatesCommand(program, streams, setExitCode, signal);
  registerStorageCommand(program, streams, setExitCode, signal);
  registerDepsCommand(program, streams, setExitCode, signal);
  registerInsightsCommand(program, streams, setExitCode, signal);
  registerHistoryCommand(program, streams, setExitCode);
  registerIndexCommand(program, streams, setExitCode);
  registerReportCommand(program, streams, setExitCode, signal);
  registerStatusCommand(program, streams, setExitCode);
  registerCleanCommand(program, streams, setExitCode);
  registerSleepCommand(program, streams, setExitCode, signal);
  registerPlanCommand(program, streams, setExitCode, signal);
  registerWakeCommand(program, streams, setExitCode, signal);
  registerDevCommand(program, streams, setExitCode, signal);
  registerRecoveryCommand(program, streams, setExitCode);
  registerProtectCommands(program, streams, setExitCode);
  registerOperationsCommand(program, streams, setExitCode);
  registerPolicyCommand(program, streams, setExitCode);
  registerScheduleCommand(program, streams, setExitCode);
  registerPhase4Commands(program, streams, setExitCode, signal);
  registerEngineCommand(program, streams, setExitCode);
  registerAuthCommands(program, streams, setExitCode);
  registerGitHubCommands(program, streams, setExitCode);
  registerWorkspaceAndCloudCommands(program, streams, setExitCode);
  registerBuildAndCacheCommands(program, streams, setExitCode);

  return {
    program,
    getExitCode: () => exitCode,
  };
}

export async function runCli(
  argv: readonly string[],
  customStreams?: Partial<CliStreams>,
  signal?: AbortSignal,
): Promise<CliExecutionResult> {
  const streams: CliStreams = {
    stdout: customStreams?.stdout ?? process.stdout,
    stderr: customStreams?.stderr ?? process.stderr,
    isStderrTty: customStreams?.isStderrTty ?? Boolean(process.stderr.isTTY),
    isStdoutTty: customStreams?.isStdoutTty ?? Boolean(process.stdout.isTTY),
    cwd: customStreams?.cwd ?? process.cwd(),
  };

  const { program, getExitCode } = buildCliProgram(streams, signal);

  try {
    await program.parseAsync([...argv], { from: "user" });
    return { exitCode: getExitCode() };
  } catch (error) {
    if (error instanceof CommanderError) {
      if (error.code === "commander.helpDisplayed" || error.code === "commander.version") {
        return { exitCode: EXIT_CODES.SUCCESS };
      }
      return { exitCode: EXIT_CODES.INVALID_ARGS };
    }

    if (error instanceof OrbitError) {
      streams.stderr.write(`Error (${error.code}): ${error.message}\n`);
      if (error.code === "AUTHORIZATION_REQUIRED") {
        return { exitCode: EXIT_CODES.AUTHORIZATION_REQUIRED };
      }
      if (error.code === "UNSAFE_CANDIDATE" || error.code === "UNSUPPORTED_PLATFORM") {
        return { exitCode: EXIT_CODES.UNSAFE_CANDIDATE };
      }
      if (error.code === "STALE_PLAN") {
        return { exitCode: EXIT_CODES.STALE_PLAN };
      }
      if (error.code === "PROTECTED_PROJECT") {
        return { exitCode: EXIT_CODES.PROTECTED_PROJECT };
      }
      if (error.code === "PACKAGE_MANAGER_CONFLICT") {
        return { exitCode: EXIT_CODES.RESTORATION_BLOCKED };
      }
      if (error.code === "OPERATION_CONFLICT") {
        return { exitCode: EXIT_CODES.OPERATION_CONFLICT };
      }
      if (error.code === "RECOVERY_REQUIRED") {
        return { exitCode: EXIT_CODES.RECOVERY_REQUIRED };
      }
      return { exitCode: EXIT_CODES.FAILURE };
    }

    const message = error instanceof Error ? error.message : String(error);
    streams.stderr.write(`Error: ${message}\n`);
    return { exitCode: EXIT_CODES.FAILURE };
  }
}
