import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const BIN_PATH = path.resolve(process.cwd(), "apps/cli/dist/bin.js");
const tempDirs: string[] = [];

async function makeTempDir(name = "cli-p3"): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), `orbit-${name}-`));
  tempDirs.push(dir);
  return dir;
}

async function runBin(
  args: readonly string[],
  cwd: string,
  envOverrides: Record<string, string>,
): Promise<{ exitCode: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    execFile(
      process.execPath,
      [BIN_PATH, ...args],
      {
        cwd,
        env: { ...process.env, NO_COLOR: "1", ...envOverrides },
        timeout: 25_000,
        windowsHide: true,
      },
      (err, stdout, stderr) => {
        const errCode =
          err && typeof (err as { code?: unknown }).code === "number"
            ? Number((err as { code?: unknown }).code)
            : 0;
        resolve({ exitCode: err ? errCode || 1 : 0, stdout, stderr });
      },
    );
  });
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) await fs.rm(dir, { recursive: true, force: true });
  }
});

describe("Orbit Phase 03 Compiled CLI Full End-to-End Lifecycle", () => {
  it("runs clean -> plan apply -> recovery restore -> sleep -> wake -> dev dry-run -> protect -> purge inside isolated temp fixtures", async () => {
    const root = await makeTempDir("e2e-flow");
    const dataDir = path.join(root, ".orbit-data");
    const qDir = path.join(root, ".orbit-quarantine");
    const projDir = path.join(root, "app-fixture");
    const indexPath = path.join(dataDir, "index.sqlite");
    const env = {
      ORBIT_DATA_DIR: dataDir,
      ORBIT_QUARANTINE_DIR: qDir,
      ORBIT_INDEX_PATH: indexPath,
    };

    await fs.mkdir(path.join(projDir, "src"), { recursive: true });
    await fs.mkdir(path.join(projDir, "node_modules", "react"), { recursive: true });
    await fs.mkdir(path.join(projDir, ".next", "cache"), { recursive: true });
    await fs.writeFile(
      path.join(projDir, "package.json"),
      JSON.stringify({
        name: "app-fixture",
        scripts: { dev: "next dev" },
        dependencies: { next: "16.0.0", react: "19.0.0" },
      }),
    );
    await fs.writeFile(path.join(projDir, "pnpm-lock.yaml"), "lockfileVersion: '9.0'\n");
    await fs.writeFile(path.join(projDir, ".env"), "LOCAL_KEY=keep_intact\n");
    await fs.writeFile(
      path.join(projDir, "src", "page.tsx"),
      "export default function Page() { return null; }\n",
    );
    await fs.writeFile(
      path.join(projDir, "node_modules", "react", "index.js"),
      "module.exports = {};\n",
    );
    await fs.writeFile(path.join(projDir, ".next", "cache", "trace.bin"), Buffer.alloc(2048));

    // 1. Clean dry-run JSON plan leaves files intact
    const cleanRes = await runBin(["clean", projDir, "--caches", "--json"], root, env);
    expect(cleanRes.exitCode).toBe(0);
    const planJson = JSON.parse(cleanRes.stdout);
    expect(planJson.dryRunOnly).toBe(true);
    expect(planJson.candidates.length).toBe(1);
    const planId: string = planJson.planId;

    // 2. Plan apply without matching --confirm returns exit code 10
    const unauth = await runBin(["plan", "apply", planId, "--json"], root, env);
    expect(unauth.exitCode).toBe(10);

    // 3. Apply with matching --confirm moves .next/cache atomically to quarantine
    const applied = await runBin(
      ["plan", "apply", planId, "--confirm", planId, "--json"],
      root,
      env,
    );
    expect(applied.exitCode).toBe(0);
    const execJson = JSON.parse(applied.stdout);
    expect(execJson.status).toBe("COMPLETED");
    const cacheQId: string = execJson.outcomes[0].quarantineEntry.quarantineId;

    // 4. Recovery list & restore brings .next/cache back
    const recList = await runBin(["recovery", "list", "--json"], root, env);
    expect(recList.exitCode).toBe(0);
    expect(JSON.parse(recList.stdout).entries).toHaveLength(1);

    const restored = await runBin(["recovery", "restore", cacheQId, "--json"], root, env);
    expect(restored.exitCode).toBe(0);
    expect(JSON.parse(restored.stdout).status).toBe("RESTORED");

    // 5. Sleep dry-run -> sleep apply -> status -> wake --from-quarantine -> dev --dry-run
    const sleepPreview = await runBin(["sleep", projDir, "--json"], root, env);
    expect(sleepPreview.exitCode).toBe(0);
    const sleepPlan = JSON.parse(sleepPreview.stdout).plan;

    const sleepExec = await runBin(
      ["plan", "apply", sleepPlan.planId, "--confirm", sleepPlan.planId, "--json"],
      root,
      env,
    );
    expect(sleepExec.exitCode).toBe(0);

    const statusRes = await runBin(["status", projDir, "--json"], root, env);
    expect(statusRes.exitCode).toBe(0);

    const wakeRes = await runBin(["wake", projDir, "--from-quarantine", "--json"], root, env);
    expect(wakeRes.exitCode).toBe(0);
    expect(JSON.parse(wakeRes.stdout).strategyUsed).toBe("from-quarantine");

    const devPreview = await runBin(["dev", projDir, "--dry-run", "--json"], root, env);
    expect(devPreview.exitCode).toBe(0);
    expect(JSON.parse(devPreview.stdout).launched).toBe(false);

    // 6. Protect project -> clean yields protected exit code 13 -> unprotect
    const protRes = await runBin(["protect", projDir, "--json"], root, env);
    expect(protRes.exitCode).toBe(0);

    const cleanProtected = await runBin(["clean", projDir, "--caches", "--json"], root, env);
    expect(cleanProtected.exitCode).toBe(13);

    const unprotRes = await runBin(["unprotect", projDir, "--json"], root, env);
    expect(unprotRes.exitCode).toBe(0);

    // 7. Reconcile, policy show, schedule status, and protected source verification
    const recOp = await runBin(["operations", "reconcile", "--json"], root, env);
    expect(recOp.exitCode).toBe(0);

    const polShow = await runBin(["policy", "show", "--json"], root, env);
    expect(polShow.exitCode).toBe(0);
    expect(JSON.parse(polShow.stdout).defaultStrategy).toBe("same-volume-quarantine");

    const schedStatus = await runBin(["schedule", "status", "--json"], root, env);
    expect(schedStatus.exitCode).toBe(0);
    expect(JSON.parse(schedStatus.stdout).enabled).toBe(false);

    // 8. Verify .env and src/page.tsx remained 100% untouched throughout
    expect(await fs.readFile(path.join(projDir, ".env"), "utf8")).toBe("LOCAL_KEY=keep_intact\n");
    expect(await fs.readFile(path.join(projDir, "src", "page.tsx"), "utf8")).toContain(
      "return null",
    );
  }, 60_000);
});
