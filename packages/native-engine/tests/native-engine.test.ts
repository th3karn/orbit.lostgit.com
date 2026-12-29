import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  MAX_IPC_MESSAGE_BYTES,
  NATIVE_PROTOCOL_VERSION,
  checkProtocolCompatibility,
  decodeIpcResponseLine,
  encodeIpcRequest,
  getDefaultResourceBudget,
  inspectNativeEngineHealth,
  selectExecutionBackend,
} from "../src/index.js";

const prevOverride = process.env.ORBIT_NATIVE_ENGINE_PATH;
const tempDirs: string[] = [];

afterEach(async () => {
  if (prevOverride === undefined) delete process.env.ORBIT_NATIVE_ENGINE_PATH;
  else process.env.ORBIT_NATIVE_ENGINE_PATH = prevOverride;
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) await fs.rm(dir, { recursive: true, force: true });
  }
});

describe("@orbit/native-engine contracts, IPC framing, resource budgets, and backend selection", () => {
  it("validates protocol version compatibility and rejects incompatible major versions", () => {
    expect(checkProtocolCompatibility("1.0.0", NATIVE_PROTOCOL_VERSION)).toBe(true);
    expect(checkProtocolCompatibility("1.4.0", "1.0.0")).toBe(true);
    expect(checkProtocolCompatibility("2.0.0", "1.0.0")).toBe(false);
    expect(checkProtocolCompatibility("", "1.0.0")).toBe(false);
  });

  it("frames valid IPC envelopes and rejects oversized or malformed messages", () => {
    const line = encodeIpcRequest("engine.version", { probe: true });
    const parsed = JSON.parse(line) as { protocolVersion: string; command: string };
    expect(parsed.protocolVersion).toBe(NATIVE_PROTOCOL_VERSION);
    expect(parsed.command).toBe("engine.version");

    const okResp = JSON.stringify({
      protocolVersion: NATIVE_PROTOCOL_VERSION,
      requestId: "req_1",
      ok: true,
      result: { engineVersion: "0.5.0" },
      error: null,
    });
    expect(decodeIpcResponseLine(okResp).ok).toBe(true);

    const mismatchResp = JSON.stringify({
      protocolVersion: "9.0.0",
      requestId: "req_2",
      ok: true,
      result: {},
      error: null,
    });
    expect(() => decodeIpcResponseLine(mismatchResp)).toThrow(/protocol mismatch/i);

    expect(() => decodeIpcResponseLine("{bad-json")).toThrow();
    expect(() => decodeIpcResponseLine("x".repeat(MAX_IPC_MESSAGE_BYTES + 16))).toThrow(
      /exceeds max size/i,
    );
  });

  it("computes conservative bounded resource profiles tailored to logical CPU counts", () => {
    const eco = getDefaultResourceBudget("ECO", 4);
    const bal = getDefaultResourceBudget("BALANCED", 4);
    const perf = getDefaultResourceBudget("PERFORMANCE", 8);

    expect(eco.maxTraversalWorkers).toBe(1);
    expect(eco.maxHashingWorkers).toBe(1);
    expect(bal.maxTraversalWorkers).toBe(4);
    expect(bal.maxHashingWorkers).toBe(2);
    expect(perf.maxTraversalWorkers).toBeGreaterThanOrEqual(bal.maxTraversalWorkers);
    expect(perf.softMemoryBudgetMb).toBeGreaterThan(eco.softMemoryBudgetMb ?? 0);
  });

  it("falls back cleanly under AUTO and rejects clearly under NATIVE when binary is missing", async () => {
    const temp = await fs.mkdtemp(path.join(os.tmpdir(), "orbit-ne-missing-"));
    tempDirs.push(temp);
    process.env.ORBIT_NATIVE_ENGINE_PATH = path.join(temp, "does-not-exist.exe");

    const autoSel = await selectExecutionBackend("auto");
    expect(autoSel.selected).toBe("typescript");
    expect(autoSel.fallbackReason).toContain("orbit-engine");

    const tsSel = await selectExecutionBackend("typescript");
    expect(tsSel.selected).toBe("typescript");
    expect(tsSel.fallbackReason).toBeNull();

    await expect(selectExecutionBackend("native")).rejects.toThrow(/orbit-engine/);

    const diag = await inspectNativeEngineHealth("BALANCED");
    expect(diag.resolution.available).toBe(false);
    expect(diag.hostDiagnostic.logicalCpus).toBeGreaterThanOrEqual(1);
  });
});
