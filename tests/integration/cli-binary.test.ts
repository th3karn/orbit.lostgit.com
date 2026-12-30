import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { afterEach, describe, expect, it } from "vitest";

const execFileAsync = promisify(execFile);
const CLI_BIN = path.resolve(process.cwd(), "apps/cli/dist/bin.js");
const tempDirs: string[] = [];

async function makeTempDir(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "orbit-cli-bin-test-"));
  tempDirs.push(dir);
  return dir;
}

async function runBinary(args: readonly string[], envOverrides?: Record<string, string>) {
  try {
    const { stdout, stderr } = await execFileAsync(process.execPath, [CLI_BIN, ...args], {
      env: { ...process.env, ...envOverrides },
      timeout: 15_000,
    });
    return { exitCode: 0, stdout, stderr };
  } catch (error) {
    const err = error as { code?: number; stdout?: string; stderr?: string };
    return {
      exitCode: typeof err.code === "number" ? err.code : 1,
      stdout: err.stdout ?? "",
      stderr: err.stderr ?? "",
    };
  }
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      await fs.rm(dir, { recursive: true, force: true });
    }
  }
});

describe("Compiled Orbit CLI Binary Integration", () => {
  it("runs --help, --version, and doctor --json through compiled dist/bin.js", async () => {
    const help = await runBinary(["--help"]);
    expect(help.exitCode).toBe(0);
    expect(help.stdout).toContain("Orbit by LostGit Solutions");

    const version = await runBinary(["--version"]);
    expect(version.exitCode).toBe(0);
    expect(version.stdout.trim()).toBe("0.6.0");

    const doctor = await runBinary(["doctor", "--json"]);
    expect(doctor.exitCode).toBe(0);
    const parsedDoctor = JSON.parse(doctor.stdout);
    expect(parsedDoctor.schemaVersion).toBe("1.0.0");
    expect(parsedDoctor.nodeVersion).toBe(process.version);
  }, 30_000);

  it("scans fixtures read-only, handles NO_COLOR, and returns exit code 3 on partial failures", async () => {
    const root = await makeTempDir();
    const validProj = path.join(root, "valid-app");
    await fs.mkdir(path.join(validProj, "node_modules"), { recursive: true });
    const manifestContent = JSON.stringify({
      name: "valid-app",
      dependencies: { react: "19.0.0" },
    });
    await fs.writeFile(path.join(validProj, "package.json"), manifestContent);
    await fs.writeFile(path.join(validProj, "pnpm-lock.yaml"), "");
    await fs.writeFile(path.join(validProj, "node_modules", "lib.js"), Buffer.alloc(1024));

    const cleanScan = await runBinary(["scan", root, "--json"]);
    expect(cleanScan.exitCode).toBe(0);
    expect(cleanScan.stdout.includes("\u001b[")).toBe(false);
    const cleanJson = JSON.parse(cleanScan.stdout);
    expect(cleanJson.schemaVersion).toBe("1.0.0");
    expect(cleanJson.projects).toHaveLength(1);

    // Ensure original manifest untouched
    expect(await fs.readFile(path.join(validProj, "package.json"), "utf8")).toBe(manifestContent);

    // NO_COLOR mode produces ANSI-free table output
    const noColorScan = await runBinary(["scan", root], { NO_COLOR: "1" });
    expect(noColorScan.exitCode).toBe(0);
    expect(noColorScan.stdout.includes("\u001b[")).toBe(false);

    // Add malformed package.json to verify exit code 3 (partial failure) with valid JSON output
    const badProj = path.join(root, "bad-app");
    await fs.mkdir(badProj, { recursive: true });
    await fs.writeFile(path.join(badProj, "package.json"), "{ bad json");

    const partialScan = await runBinary(["scan", root, "--json"]);
    expect(partialScan.exitCode).toBe(3);
    const partialJson = JSON.parse(partialScan.stdout);
    expect(partialJson.projects).toHaveLength(2);
    expect(partialJson.summary.hasRecoverableFailures).toBe(true);
  }, 60_000);

  it("returns exit code 2 on invalid arguments and 1 on missing root", async () => {
    const invalidCmd = await runBinary(["nonexistent-command"]);
    expect(invalidCmd.exitCode).toBe(2);

    const missingRoot = await runBinary(["scan", path.join(os.tmpdir(), "orbit-missing-root-xyz")]);
    expect(missingRoot.exitCode).toBe(1);
  });
});
