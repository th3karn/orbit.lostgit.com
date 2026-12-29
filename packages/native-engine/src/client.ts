import { execFile } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  EngineHealthSchema,
  EngineVersionSchema,
  IpcResponseEnvelopeSchema,
  MAX_IPC_MESSAGE_BYTES,
  NATIVE_PROTOCOL_VERSION,
  checkProtocolCompatibility,
  getDefaultResourceBudget,
  type EngineHealth,
  type EngineMode,
  type EngineVersion,
  type ExecutionProfile,
  type IpcRequestEnvelope,
  type IpcResponseEnvelope,
} from "./contracts.js";

export interface NativeEngineResolution {
  available: boolean;
  binaryPath: string | null;
  source: "env-override" | "repo-release" | "repo-debug" | "missing";
  reason: string | null;
}

/**
 * Resolves the trusted Orbit native engine binary ONLY from explicit Orbit-managed
 * locations (never from untrusted discovered project directories).
 */
export async function resolveNativeEngineBinary(): Promise<NativeEngineResolution> {
  const exeName = process.platform === "win32" ? "orbit-engine.exe" : "orbit-engine";
  const envOverride = process.env.ORBIT_NATIVE_ENGINE_PATH?.trim();
  const candidates: Array<{ path: string; source: NativeEngineResolution["source"] }> = [];

  if (envOverride) {
    candidates.push({ path: path.resolve(envOverride), source: "env-override" });
  }
  candidates.push(
    { path: path.resolve(process.cwd(), "target", "release", exeName), source: "repo-release" },
    { path: path.resolve(process.cwd(), "target", "debug", exeName), source: "repo-debug" },
  );

  for (const cand of candidates) {
    try {
      const st = await fs.lstat(cand.path);
      if (st.isFile() && !st.isSymbolicLink()) {
        return { available: true, binaryPath: cand.path, source: cand.source, reason: null };
      }
    } catch {
      // continue checking next trusted location
    }
  }

  return {
    available: false,
    binaryPath: null,
    source: "missing",
    reason:
      "Compiled Rust binary `orbit-engine` not found. Build with `pnpm native:build:release` (requires platform C/C++ linker) or run with `--engine auto` / `--engine typescript`.",
  };
}

export async function selectExecutionBackend(requested: EngineMode): Promise<{
  requested: EngineMode;
  selected: "native" | "typescript";
  binaryPath: string | null;
  fallbackReason: string | null;
}> {
  if (requested === "typescript") {
    return { requested, selected: "typescript", binaryPath: null, fallbackReason: null };
  }

  const res = await resolveNativeEngineBinary();
  if (res.available && res.binaryPath) {
    return { requested, selected: "native", binaryPath: res.binaryPath, fallbackReason: null };
  }

  if (requested === "native") {
    throw new Error(res.reason ?? "Native Rust engine binary is unavailable.");
  }

  return {
    requested,
    selected: "typescript",
    binaryPath: null,
    fallbackReason: res.reason ?? "Native binary unavailable; using portable TypeScript engine.",
  };
}

export function encodeIpcRequest(command: string, payload: unknown = {}): string {
  const env: IpcRequestEnvelope = {
    protocolVersion: NATIVE_PROTOCOL_VERSION,
    requestId: `req_${crypto.randomBytes(6).toString("hex")}`,
    command,
    payload,
  };
  const line = JSON.stringify(env);
  if (Buffer.byteLength(line, "utf8") > MAX_IPC_MESSAGE_BYTES) {
    throw new Error(`IPC request exceeds max size (${MAX_IPC_MESSAGE_BYTES} bytes).`);
  }
  return line;
}

export function decodeIpcResponseLine(line: string): IpcResponseEnvelope {
  if (Buffer.byteLength(line, "utf8") > MAX_IPC_MESSAGE_BYTES) {
    throw new Error(`IPC response exceeds max size (${MAX_IPC_MESSAGE_BYTES} bytes).`);
  }
  const parsed = JSON.parse(line) as unknown;
  const envelope = IpcResponseEnvelopeSchema.parse(parsed);
  if (!checkProtocolCompatibility(NATIVE_PROTOCOL_VERSION, envelope.protocolVersion)) {
    throw new Error(
      `Engine protocol mismatch: client=${NATIVE_PROTOCOL_VERSION}, engine=${envelope.protocolVersion}.`,
    );
  }
  return envelope;
}

export async function invokeNativeEngineStdio(params: {
  binaryPath: string;
  command: string;
  payload?: unknown;
  timeoutMs?: number;
  profile?: ExecutionProfile;
}): Promise<IpcResponseEnvelope> {
  const encoded = encodeIpcRequest(params.command, params.payload ?? {});
  const args = ["--stdio"];
  if (params.profile) {
    args.push("--profile", params.profile.toLowerCase());
  }

  return new Promise((resolve, reject) => {
    const child = execFile(
      params.binaryPath,
      args,
      {
        shell: false,
        windowsHide: true,
        timeout: params.timeoutMs ?? 60_000,
        maxBuffer: MAX_IPC_MESSAGE_BYTES,
      },
      (err, stdout) => {
        const line = stdout
          .trim()
          .split(/\r?\n/)
          .find((l) => l.trim().length > 0);
        if (!line) {
          reject(
            err ?? new Error("Native engine closed stdout without returning an IPC response."),
          );
          return;
        }
        try {
          resolve(decodeIpcResponseLine(line));
        } catch (decodeErr) {
          reject(decodeErr);
        }
      },
    );

    child.stdin?.write(`${encoded}\n`);
    child.stdin?.end();
  });
}

export async function inspectNativeEngineHealth(profile: ExecutionProfile = "BALANCED"): Promise<{
  resolution: NativeEngineResolution;
  version: EngineVersion | null;
  health: EngineHealth | null;
  hostDiagnostic: {
    os: string;
    arch: string;
    logicalCpus: number;
    defaultBudget: ReturnType<typeof getDefaultResourceBudget>;
    nodeVersion: string;
  };
}> {
  const resolution = await resolveNativeEngineBinary();
  const hostDiagnostic = {
    os: process.platform,
    arch: process.arch,
    logicalCpus: Math.max(1, os.cpus().length),
    defaultBudget: getDefaultResourceBudget(profile, os.cpus().length),
    nodeVersion: process.version,
  };

  if (!resolution.available || !resolution.binaryPath) {
    return { resolution, version: null, health: null, hostDiagnostic };
  }

  try {
    const verResp = await invokeNativeEngineStdio({
      binaryPath: resolution.binaryPath,
      command: "engine.version",
      profile,
    });
    const healthResp = await invokeNativeEngineStdio({
      binaryPath: resolution.binaryPath,
      command: "engine.health",
      profile,
    });
    return {
      resolution,
      version: verResp.ok && verResp.result ? EngineVersionSchema.parse(verResp.result) : null,
      health:
        healthResp.ok && healthResp.result ? EngineHealthSchema.parse(healthResp.result) : null,
      hostDiagnostic,
    };
  } catch {
    return { resolution, version: null, health: null, hostDiagnostic };
  }
}
