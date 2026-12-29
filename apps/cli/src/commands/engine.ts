import type { Command } from "commander";
import {
  EngineModeSchema,
  ExecutionProfileSchema,
  NATIVE_ENGINE_SCHEMA_VERSION,
  NATIVE_PROTOCOL_VERSION,
  getDefaultResourceBudget,
  inspectNativeEngineHealth,
  invokeNativeEngineStdio,
  selectExecutionBackend,
  type EngineMode,
  type ExecutionProfile,
} from "@orbit/native-engine";
import { EXIT_CODES, type OrbitExitCode } from "../diagnostics/exit-codes.js";
import { formatJsonOutput } from "../formatters/json.js";
import type { CliStreams } from "../presentation/terminal.js";

export async function resolveRequestedEngineBackend(
  rawMode: string | undefined,
  streams: CliStreams,
  isJson: boolean,
): Promise<{ selected: "native" | "typescript"; binaryPath: string | null } | null> {
  const parsed = EngineModeSchema.safeParse((rawMode ?? "auto").toLowerCase());
  if (!parsed.success) {
    streams.stderr.write(`Invalid --engine "${rawMode}". Expected auto, native, or typescript.\n`);
    return null;
  }
  const mode: EngineMode = parsed.data;
  const selection = await selectExecutionBackend(mode);
  if (selection.fallbackReason && !isJson) {
    streams.stderr.write(`Engine note: ${selection.fallbackReason}\n`);
  }
  return { selected: selection.selected, binaryPath: selection.binaryPath };
}

export function registerEngineCommand(
  program: Command,
  streams: CliStreams,
  setExitCode: (code: OrbitExitCode) => void,
): void {
  const eng = program
    .command("engine")
    .description("Inspect Rust native performance engine status, protocol, profiles, and tasks");

  eng
    .command("version")
    .description("Display native engine and IPC protocol versions")
    .option("--json", "Output JSON", false)
    .action(async (opts: { json?: boolean }) => {
      const diag = await inspectNativeEngineHealth();
      const payload = {
        protocolVersion: NATIVE_PROTOCOL_VERSION,
        schemaVersion: NATIVE_ENGINE_SCHEMA_VERSION,
        nativeBinaryAvailable: diag.resolution.available,
        binaryPath: diag.resolution.binaryPath,
        nativeVersion: diag.version,
        reason: diag.resolution.reason,
      };
      if (opts.json) {
        streams.stdout.write(formatJsonOutput(payload));
      } else {
        streams.stdout.write(
          `Orbit Native Engine Protocol: ${NATIVE_PROTOCOL_VERSION} (schema ${NATIVE_ENGINE_SCHEMA_VERSION})\n` +
            `Binary available: ${diag.resolution.available ? `yes (${diag.resolution.binaryPath})` : "no (portable TypeScript active)"}\n` +
            (diag.resolution.reason ? `Note: ${diag.resolution.reason}\n` : ""),
        );
      }
    });

  eng
    .command("status")
    .description("Report native engine health and host execution diagnostics")
    .option("--json", "Output JSON", false)
    .action(async (opts: { json?: boolean }) => {
      const diag = await inspectNativeEngineHealth();
      if (opts.json) {
        streams.stdout.write(formatJsonOutput(diag as unknown as Record<string, unknown>));
      } else {
        streams.stdout.write(
          `Native Engine Status: ${diag.resolution.available ? "AVAILABLE" : "UNAVAILABLE (fallback: typescript)"}\n` +
            `Host: ${diag.hostDiagnostic.os} ${diag.hostDiagnostic.arch} · ${diag.hostDiagnostic.logicalCpus} logical CPUs · Node ${diag.hostDiagnostic.nodeVersion}\n` +
            `Default Profile: ${diag.hostDiagnostic.defaultBudget.profile} (traversal=${diag.hostDiagnostic.defaultBudget.maxTraversalWorkers}, hashing=${diag.hostDiagnostic.defaultBudget.maxHashingWorkers}, queue=${diag.hostDiagnostic.defaultBudget.maxQueueDepth})\n` +
            (diag.resolution.reason ? `Detail: ${diag.resolution.reason}\n` : ""),
        );
      }
    });

  eng
    .command("capabilities")
    .description("List supported native engine capabilities and honest platform limitations")
    .option("--json", "Output JSON", false)
    .action(async (opts: { json?: boolean }) => {
      const diag = await inspectNativeEngineHealth();
      if (opts.json) {
        streams.stdout.write(
          formatJsonOutput({
            nativeAvailable: diag.resolution.available,
            capabilities: diag.health?.capabilities ?? null,
            reason: diag.resolution.reason,
          }),
        );
      } else if (diag.health?.capabilities) {
        streams.stdout.write(`${JSON.stringify(diag.health.capabilities, null, 2)}\n`);
      } else {
        streams.stdout.write(
          `Native capabilities unavailable (binary not built on this host).\n${diag.resolution.reason ?? ""}\n`,
        );
      }
    });

  eng
    .command("doctor")
    .description("Diagnose native engine availability, linker prerequisites, and protocol")
    .option("--json", "Output JSON", false)
    .action(async (opts: { json?: boolean }) => {
      const diag = await inspectNativeEngineHealth();
      if (opts.json) {
        streams.stdout.write(formatJsonOutput(diag as unknown as Record<string, unknown>));
      } else {
        streams.stdout.write(
          `Orbit Native Engine Doctor\n` +
            `  Protocol Version : ${NATIVE_PROTOCOL_VERSION}\n` +
            `  Binary Source    : ${diag.resolution.source}\n` +
            `  Binary Path      : ${diag.resolution.binaryPath ?? "(not built)"}\n` +
            `  Logical CPUs     : ${diag.hostDiagnostic.logicalCpus}\n` +
            `  Fallback Mode    : portable TypeScript (@orbit/scanner, @orbit/storage, @orbit/duplicates)\n` +
            (diag.resolution.reason ? `  Diagnostic       : ${diag.resolution.reason}\n` : ""),
        );
      }
      if (!diag.resolution.available) {
        setExitCode(EXIT_CODES.SUCCESS);
      }
    });

  eng
    .command("profile")
    .description("Inspect resource budget limits for ECO, BALANCED, or PERFORMANCE profiles")
    .argument("[profile]", "Profile name: eco | balanced | performance", "balanced")
    .option("--json", "Output JSON", false)
    .action(async (profileRaw: string, opts: { json?: boolean }) => {
      const parsed = ExecutionProfileSchema.safeParse(profileRaw.toUpperCase());
      if (!parsed.success) {
        streams.stderr.write(
          `Invalid profile "${profileRaw}". Expected eco, balanced, or performance.\n`,
        );
        setExitCode(EXIT_CODES.INVALID_ARGS);
        return;
      }
      const profile: ExecutionProfile = parsed.data;
      const diag = await inspectNativeEngineHealth(profile);
      const budget = getDefaultResourceBudget(profile, diag.hostDiagnostic.logicalCpus);
      if (opts.json) {
        streams.stdout.write(formatJsonOutput(budget as unknown as Record<string, unknown>));
      } else {
        streams.stdout.write(
          `Resource Profile: ${budget.profile}\n` +
            `  Traversal Workers : ${budget.maxTraversalWorkers}\n` +
            `  Hashing Workers   : ${budget.maxHashingWorkers}\n` +
            `  Open File Handles : ${budget.maxOpenFileHandles}\n` +
            `  Max Queue Depth   : ${budget.maxQueueDepth}\n` +
            `  Stream Buffer     : ${budget.streamingBufferBytes} bytes\n` +
            `  DB Batch Size     : ${budget.databaseBatchSize}\n` +
            `  Soft Mem Budget   : ${budget.softMemoryBudgetMb ?? "none"} MiB (advisory)\n`,
        );
      }
    });

  eng
    .command("tasks")
    .description("Inspect active native engine tasks (honestly unavailable without daemon)")
    .option("--json", "Output JSON", false)
    .action(async (opts: { json?: boolean }) => {
      const diag = await inspectNativeEngineHealth();
      if (diag.resolution.available && diag.resolution.binaryPath) {
        const resp = await invokeNativeEngineStdio({
          binaryPath: diag.resolution.binaryPath,
          command: "engine.tasks",
        });
        if (opts.json) {
          streams.stdout.write(formatJsonOutput(resp as unknown as Record<string, unknown>));
        } else {
          streams.stdout.write(`${JSON.stringify(resp.result ?? [], null, 2)}\n`);
        }
        return;
      }
      const msg =
        "No persistent native daemon is running and `orbit-engine` binary is not built on this host.";
      if (opts.json) {
        streams.stdout.write(formatJsonOutput({ tasks: [], available: false, reason: msg }));
      } else {
        streams.stdout.write(`${msg}\n`);
      }
    });

  eng
    .command("benchmark")
    .description("Explain or run reproducible native vs TypeScript benchmark comparison")
    .option("--json", "Output JSON", false)
    .action(async (opts: { json?: boolean }) => {
      const diag = await inspectNativeEngineHealth();
      const info = {
        nativeBinaryAvailable: diag.resolution.available,
        command: "pnpm benchmark:compare",
        note: diag.resolution.available
          ? "Run `pnpm benchmark:compare` to compare TypeScript and native Rust timings inside isolated os.tmpdir() fixtures."
          : "Native binary is not compiled on this host; `pnpm benchmark:compare` records TypeScript baselines and marks Rust honestly unavailable.",
      };
      if (opts.json) {
        streams.stdout.write(formatJsonOutput(info));
      } else {
        streams.stdout.write(`${info.note}\n`);
      }
    });
}
