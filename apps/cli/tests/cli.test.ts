import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { PassThrough } from "node:stream";
import { afterEach, describe, expect, it } from "vitest";
import { EXIT_CODES, runCli } from "../src/index.js";
import { sanitizeTerminalText } from "../src/presentation/terminal.js";

const tempDirs: string[] = [];

async function makeTempDir(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "orbit-cli-test-"));
  tempDirs.push(dir);
  return dir;
}

function createMemoryStreams(cwd: string) {
  let stdoutText = "";
  let stderrText = "";
  const stdout = new PassThrough();
  const stderr = new PassThrough();
  stdout.on("data", (chunk) => {
    stdoutText += chunk.toString();
  });
  stderr.on("data", (chunk) => {
    stderrText += chunk.toString();
  });
  return {
    streams: {
      stdout,
      stderr,
      isStderrTty: false,
      isStdoutTty: false,
      cwd,
    },
    getStdout: () => stdoutText,
    getStderr: () => stderrText,
  };
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      await fs.rm(dir, { recursive: true, force: true });
    }
  }
});

describe("Orbit CLI", () => {
  it("sanitizes untrusted terminal control sequences", () => {
    expect(sanitizeTerminalText("safe-\u001b[31mred\u001b[0m\nname")).toBe("safe-redname");
  });

  it("prints help and version with exit code 0", async () => {
    const helpIo = createMemoryStreams(process.cwd());
    const helpRes = await runCli(["--help"], helpIo.streams);
    expect(helpRes.exitCode).toBe(EXIT_CODES.SUCCESS);
    expect(helpIo.getStdout()).toContain("Orbit by LostGit Solutions");
    expect(helpIo.getStdout()).toContain("scan");
    expect(helpIo.getStdout()).toContain("stats");
    expect(helpIo.getStdout()).toContain("doctor");

    const verIo = createMemoryStreams(process.cwd());
    const verRes = await runCli(["--version"], verIo.streams);
    expect(verRes.exitCode).toBe(EXIT_CODES.SUCCESS);
    expect(verIo.getStdout().trim()).toBe("0.6.0");
  });

  it("outputs valid ANSI-free JSON for scan, stats, and doctor", async () => {
    const root = await makeTempDir();
    const appDir = path.join(root, "demo-next");
    await fs.mkdir(path.join(appDir, "node_modules"), { recursive: true });
    await fs.writeFile(
      path.join(appDir, "package.json"),
      JSON.stringify({ name: "demo-next", dependencies: { next: "16.0.0", react: "19.0.0" } }),
    );
    await fs.writeFile(path.join(appDir, "pnpm-lock.yaml"), "");
    await fs.writeFile(path.join(appDir, "node_modules", "bundle.js"), Buffer.alloc(2048));

    const scanIo = createMemoryStreams(root);
    const scanRes = await runCli(
      ["scan", root, "--json", "--depth", "4", "--concurrency", "2"],
      scanIo.streams,
    );
    expect(scanRes.exitCode).toBe(EXIT_CODES.SUCCESS);
    const scanOut = scanIo.getStdout();
    expect(scanOut.includes("\u001b[")).toBe(false);
    const parsedScan = JSON.parse(scanOut);
    expect(parsedScan.schemaVersion).toBe("1.0.0");
    expect(parsedScan.projects).toHaveLength(1);
    expect(parsedScan.projects[0].name).toBe("demo-next");
    expect(parsedScan.projects[0].logicalDependencyBytes).toBe(2048);

    const noSizeIo = createMemoryStreams(root);
    const noSizeRes = await runCli(["scan", root, "--json", "--no-size"], noSizeIo.streams);
    expect(noSizeRes.exitCode).toBe(EXIT_CODES.SUCCESS);
    const parsedNoSize = JSON.parse(noSizeIo.getStdout());
    expect(parsedNoSize.projects[0].logicalDependencyBytes).toBeNull();

    const statsIo = createMemoryStreams(root);
    const statsRes = await runCli(["stats", root, "--json"], statsIo.streams);
    expect(statsRes.exitCode).toBe(EXIT_CODES.SUCCESS);
    const parsedStats = JSON.parse(statsIo.getStdout());
    expect(parsedStats.schemaVersion).toBe("1.0.0");
    expect(parsedStats.totalProjects).toBe(1);
    expect(parsedStats.totalDependencyLogicalBytes).toBe(2048);

    const docIo = createMemoryStreams(root);
    const docRes = await runCli(["doctor", "--json"], docIo.streams);
    expect(docRes.exitCode).toBe(EXIT_CODES.SUCCESS);
    const parsedDoc = JSON.parse(docIo.getStdout());
    expect(parsedDoc.schemaVersion).toBe("1.0.0");
    expect(parsedDoc.nodeVersion).toBe(process.version);
    expect(Array.isArray(parsedDoc.runtimes)).toBe(true);
  });

  it("returns exit codes 1, 2, 3, and 130 appropriately", async () => {
    const missingIo = createMemoryStreams(process.cwd());
    const missingRes = await runCli(
      ["scan", path.join(os.tmpdir(), "orbit-nonexistent-xyz-999")],
      missingIo.streams,
    );
    expect(missingRes.exitCode).toBe(EXIT_CODES.FAILURE);
    expect(missingIo.getStderr()).toMatch(/Error \(PATH_NOT_FOUND\):/);

    const invalidFlagIo = createMemoryStreams(process.cwd());
    const invalidFlagRes = await runCli(["unknown-subcommand"], invalidFlagIo.streams);
    expect(invalidFlagRes.exitCode).toBe(EXIT_CODES.INVALID_ARGS);

    const partialRoot = await makeTempDir();
    await fs.mkdir(path.join(partialRoot, "bad"), { recursive: true });
    await fs.writeFile(path.join(partialRoot, "bad", "package.json"), "{ invalid");
    const partialIo = createMemoryStreams(partialRoot);
    const partialRes = await runCli(["scan", partialRoot, "--json"], partialIo.streams);
    expect(partialRes.exitCode).toBe(EXIT_CODES.PARTIAL_FAILURE);
    expect(JSON.parse(partialIo.getStdout()).summary.hasRecoverableFailures).toBe(true);

    const root = await makeTempDir();
    const controller = new AbortController();
    controller.abort();
    const cancelIo = createMemoryStreams(root);
    const cancelRes = await runCli(["scan", root], cancelIo.streams, controller.signal);
    expect(cancelRes.exitCode).toBe(EXIT_CODES.INTERRUPTED);
  });
});
