import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { resolveTrustedBackendExecutable } from "../src/execution/trusted-exec.js";

const tempDirs: string[] = [];

afterEach(async () => {
  vi.unstubAllEnvs();
  for (const dir of tempDirs.splice(0)) {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

describe("trusted pnpm executable resolution", () => {
  it("resolves pnpm 12 from a dedicated installation root without trusting .bin shims", async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "orbit-pnpm-resolver-"));
    tempDirs.push(root);
    const modules = path.join(root, "node_modules");
    const bin = path.join(modules, ".bin");
    const script = path.join(modules, "pnpm", "bin", "pnpm.mjs");
    await fs.mkdir(bin, { recursive: true });
    await fs.mkdir(path.dirname(script), { recursive: true });
    await fs.writeFile(script, "// fixture");
    await fs.writeFile(path.join(bin, process.platform === "win32" ? "pnpm.exe" : "pnpm"), "");
    vi.stubEnv("APPDATA", path.join(root, "appdata"));
    vi.stubEnv("PATH", bin);
    expect(await resolveTrustedBackendExecutable("pnpm")).toBeNull();

    vi.stubEnv("PATH", [bin, root].join(path.delimiter));
    expect(await resolveTrustedBackendExecutable("pnpm")).toMatchObject({
      executable: process.execPath,
      prefixArgs: [script],
      invocationKind: "node-script",
      scriptPath: script,
    });
  });
});
