import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { afterEach, describe, expect, it } from "vitest";
import { OrbitAnalysisBundleSchema } from "@orbit/types";

const execFileAsync = promisify(execFile);
const CLI_BIN = path.resolve(process.cwd(), "apps/cli/dist/bin.js");
const tempDirs: string[] = [];

async function makeTempDir(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "orbit-p2-cli-test-"));
  tempDirs.push(dir);
  return dir;
}

async function runCliBin(args: readonly string[], envOverrides?: Record<string, string>) {
  try {
    const { stdout, stderr } = await execFileAsync(process.execPath, [CLI_BIN, ...args], {
      env: { ...process.env, ...envOverrides },
      timeout: 25_000,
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
    const d = tempDirs.pop();
    if (d) await fs.rm(d, { recursive: true, force: true });
  }
});

describe("Phase 02 CLI Subcommands End-to-End Integration", () => {
  it("runs analyze, duplicates, storage, deps, insights, history, index, and report strictly read-only", async () => {
    const root = await makeTempDir();
    const workspace = path.join(root, "workspace");
    const indexPath = path.join(root, "orbit-test-index.db");

    const projA = path.join(workspace, "next-app");
    const projB = path.join(workspace, "api-app");
    await fs.mkdir(path.join(projA, "node_modules", "lodash"), { recursive: true });
    await fs.mkdir(path.join(projA, ".next"), { recursive: true });
    await fs.mkdir(path.join(projB, "node_modules", "lodash"), { recursive: true });

    const manifestA = JSON.stringify({
      name: "next-app",
      dependencies: { next: "16.5.3", lodash: "4.17.21" },
    });
    const manifestB = JSON.stringify({
      name: "api-app",
      dependencies: { express: "5.1.0", lodash: "4.17.21" },
    });

    await fs.writeFile(path.join(projA, "package.json"), manifestA);
    await fs.writeFile(path.join(projA, "package-lock.json"), "{}");
    await fs.writeFile(path.join(projA, ".next", "build.bin"), Buffer.alloc(4096, 0x11));

    await fs.writeFile(path.join(projB, "package.json"), manifestB);
    await fs.writeFile(path.join(projB, "package-lock.json"), "{}");

    const sharedLib = Buffer.alloc(4096, 0x77);
    const lodashManifest = JSON.stringify({ name: "lodash", version: "4.17.21" });
    await fs.writeFile(path.join(projA, "node_modules", "lodash", "package.json"), lodashManifest);
    await fs.writeFile(path.join(projA, "node_modules", "lodash", "lodash.js"), sharedLib);
    await fs.writeFile(path.join(projB, "node_modules", "lodash", "package.json"), lodashManifest);
    await fs.writeFile(path.join(projB, "node_modules", "lodash", "lodash.js"), sharedLib);

    // 1. analyze --json --mode deep
    const analyzeRes = await runCliBin([
      "analyze",
      workspace,
      "--json",
      "--mode",
      "deep",
      "--index-path",
      indexPath,
    ]);
    expect(analyzeRes.exitCode).toBe(0);
    expect(analyzeRes.stdout.includes("\u001b[")).toBe(false);
    const bundle = OrbitAnalysisBundleSchema.parse(JSON.parse(analyzeRes.stdout));
    expect(bundle.projects).toHaveLength(2);
    expect(bundle.duplicates.groups.length).toBeGreaterThanOrEqual(1);
    expect(bundle.duplicates.groups[0]?.verificationLevel).toBe("byte-verified");
    expect(bundle.measurements.confirmedRecoveredStorage.bytes).toBeNull();
    expect(bundle.measurements.confirmedRecoveredStorage.quality).toBe("unavailable");

    // 2. incremental run reuses cached hashes in SQLite
    const incrRes = await runCliBin([
      "analyze",
      workspace,
      "--json",
      "--mode",
      "standard",
      "--index-path",
      indexPath,
    ]);
    expect(incrRes.exitCode).toBe(0);
    const incrBundle = OrbitAnalysisBundleSchema.parse(JSON.parse(incrRes.stdout));
    expect(incrBundle.incrementalStats.indexHits).toBeGreaterThan(0);

    // 3. duplicates, storage, deps, insights
    const dupRes = await runCliBin(["duplicates", workspace, "--json", "--no-index"]);
    expect(dupRes.exitCode).toBe(0);
    expect(JSON.parse(dupRes.stdout).duplicates.groups.length).toBeGreaterThanOrEqual(1);

    const storRes = await runCliBin(["storage", workspace, "--json", "--no-index"]);
    expect(storRes.exitCode).toBe(0);
    expect(JSON.parse(storRes.stdout).measurements.logicalStorage.bytes).not.toBeNull();

    const depsRes = await runCliBin([
      "deps",
      workspace,
      "--json",
      "--package",
      "lodash",
      "--no-index",
    ]);
    expect(depsRes.exitCode).toBe(0);
    const depsJson = JSON.parse(depsRes.stdout);
    expect(depsJson.totalMatchingPackages).toBeGreaterThanOrEqual(1);

    const insRes = await runCliBin(["insights", workspace, "--json", "--no-index"]);
    expect(insRes.exitCode).toBe(0);
    expect(JSON.parse(insRes.stdout).inactivity).toHaveLength(2);

    // 4. index status & history
    const idxRes = await runCliBin(["index", "status", "--json", "--index-path", indexPath]);
    expect(idxRes.exitCode).toBe(0);
    expect(JSON.parse(idxRes.stdout).health.healthy).toBe(true);

    const histRes = await runCliBin(["history", workspace, "--json", "--index-path", indexPath]);
    expect(histRes.exitCode).toBe(0);
    expect(JSON.parse(histRes.stdout).snapshots).toHaveLength(2);

    // 5. report exports (CSV + HTML with path redaction)
    const outCsv = path.join(root, "report.csv");
    const outHtml = path.join(root, "report.html");
    const csvCmd = await runCliBin([
      "report",
      workspace,
      "--format",
      "csv",
      "--redact-paths",
      "--no-index",
      "--output",
      outCsv,
    ]);
    expect(csvCmd.exitCode).toBe(0);
    const csvText = await fs.readFile(outCsv, "utf8");
    expect(csvText).toContain("<root>");

    const htmlCmd = await runCliBin([
      "report",
      workspace,
      "--format",
      "html",
      "--redact-paths",
      "--no-index",
      "--output",
      outHtml,
    ]);
    expect(htmlCmd.exitCode).toBe(0);
    const htmlText = await fs.readFile(outHtml, "utf8");
    expect(htmlText).toContain("Orbit Storage Intelligence Report");

    // Verify zero mutation inside scanned workspace
    expect(await fs.readFile(path.join(projA, "package.json"), "utf8")).toBe(manifestA);
    expect(await fs.readFile(path.join(projB, "package.json"), "utf8")).toBe(manifestB);
  }, 60_000);
});
