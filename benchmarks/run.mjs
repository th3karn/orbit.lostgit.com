import crypto from "node:crypto";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { performance } from "node:perf_hooks";
import zlib from "node:zlib";
import {
  applyStoredPlanById,
  createMigrationPlan,
  createOrbitEngine,
  executeAuthorizedMigration,
  planSafeCleanupForPath,
  restoreQuarantineEntry,
  rollbackMigration,
  sleepProjectDryRunOrApply,
  stageMigrationInIsolation,
  withOrbitStore,
} from "../packages/core/dist/index.js";
import {
  buildSanitizedSubprocessEnv,
  resolveTrustedBackendExecutable,
  runTrustedBackendCommand,
} from "../packages/dependencies/dist/index.js";
import {
  invokeNativeEngineStdio,
  resolveNativeEngineBinary,
} from "../packages/native-engine/dist/index.js";
import { scanProjects } from "../packages/scanner/dist/index.js";
import { measureDependencySharing } from "../packages/shared-store/dist/index.js";

function parseArgs(argv) {
  let scenario = "10";
  let suite = "scanner";
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--scenario" && argv[i + 1]) {
      scenario = argv[i + 1];
      i += 1;
    } else if (argv[i] === "--suite" && argv[i + 1]) {
      suite = argv[i + 1];
      i += 1;
    }
  }
  return { scenario, suite };
}

async function createFixtures(root, scenario) {
  if (scenario === "hardlinks") {
    const blob = path.join(root, "_store_blob.bin");
    await fs.writeFile(blob, Buffer.alloc(64 * 1024, 0x41));
    for (let i = 0; i < 20; i += 1) {
      const p = path.join(root, `proj-${i}`);
      await fs.mkdir(path.join(p, "node_modules", "shared"), { recursive: true });
      await fs.writeFile(
        path.join(p, "package.json"),
        JSON.stringify({ name: `proj-${i}`, version: "1.0.0", dependencies: { shared: "1.0.0" } }),
      );
      await fs.writeFile(
        path.join(p, "node_modules", "shared", "package.json"),
        JSON.stringify({ name: "shared", version: "1.0.0" }),
      );
      await fs.writeFile(path.join(p, "pnpm-lock.yaml"), "");
      await fs.link(blob, path.join(p, "node_modules", "shared", "bundle.bin"));
    }
    return;
  }

  if (scenario === "workspaces") {
    const mono = path.join(root, "bench-monorepo");
    await fs.mkdir(mono, { recursive: true });
    await fs.writeFile(
      path.join(mono, "package.json"),
      JSON.stringify({ name: "bench-monorepo", private: true }),
    );
    await fs.writeFile(
      path.join(mono, "pnpm-workspace.yaml"),
      "packages:\n  - 'apps/*'\n  - 'packages/*'\n",
    );
    for (let i = 0; i < 25; i += 1) {
      const sub = path.join(mono, i % 2 === 0 ? "apps" : "packages", `pkg-${i}`);
      await fs.mkdir(path.join(sub, ".next"), { recursive: true });
      await fs.writeFile(
        path.join(sub, "package.json"),
        JSON.stringify({ name: `@bench/pkg-${i}`, dependencies: { next: "16.0.0" } }),
      );
      await fs.writeFile(path.join(sub, ".next", "trace.bin"), Buffer.alloc(4096));
    }
    return;
  }

  const count = Number.parseInt(scenario, 10) || 10;
  const dupPayload = Buffer.alloc(8192, 0x4b);
  for (let i = 0; i < count; i += 1) {
    const p = path.join(root, `project-${String(i).padStart(4, "0")}`);
    await fs.mkdir(path.join(p, "node_modules", "pkg"), { recursive: true });
    await fs.mkdir(path.join(p, ".next"), { recursive: true });
    await fs.writeFile(
      path.join(p, "package.json"),
      JSON.stringify({
        name: `project-${i}`,
        dependencies: i % 2 === 0 ? { next: "16.0.0", react: "19.0.0" } : { express: "5.0.0" },
      }),
    );
    await fs.writeFile(path.join(p, i % 2 === 0 ? "pnpm-lock.yaml" : "package-lock.json"), "");
    await fs.writeFile(
      path.join(p, "node_modules", "pkg", "package.json"),
      JSON.stringify({ name: "pkg", version: "1.0.0" }),
    );
    await fs.writeFile(path.join(p, "node_modules", "pkg", "index.js"), dupPayload);
    await fs.writeFile(path.join(p, ".next", "cache.bin"), Buffer.alloc(2048, i % 256));
  }
}

async function runPhase2Suite(suite) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), `orbit-p2-bench-${suite}-`));
  const workspace = path.join(root, "workspace");
  const indexPath = path.join(root, "bench-index.db");
  await fs.mkdir(workspace, { recursive: true });

  try {
    const fixtureType = suite === "storage" ? "hardlinks" : "20";
    await createFixtures(workspace, fixtureType);
    const engine = createOrbitEngine();

    if (suite === "duplicates") {
      const t0 = performance.now();
      const quick = await engine.analyzeWorkspace({
        root: workspace,
        mode: "quick",
        indexMode: "no-index",
      });
      const quickMs = performance.now() - t0;

      const t1 = performance.now();
      const std = await engine.analyzeWorkspace({
        root: workspace,
        mode: "standard",
        indexMode: "no-index",
      });
      const stdMs = performance.now() - t1;

      const t2 = performance.now();
      const deep = await engine.analyzeWorkspace({
        root: workspace,
        mode: "deep",
        indexMode: "no-index",
      });
      const deepMs = performance.now() - t2;

      console.log(
        JSON.stringify(
          {
            suite,
            projects: deep.bundle.projects.length,
            quickMs: Number(quickMs.toFixed(2)),
            standardMs: Number(stdMs.toFixed(2)),
            deepMs: Number(deepMs.toFixed(2)),
            duplicateGroupsDeep: deep.bundle.duplicates.groups.length,
            filesByteVerified: deep.bundle.duplicates.filesByteVerified,
            quickGroups: quick.bundle.duplicates.groups.length,
            standardFilesHashed: std.bundle.duplicates.filesHashed,
          },
          null,
          2,
        ),
      );
      return;
    }

    // storage or incremental
    const coldT = performance.now();
    const first = await engine.analyzeWorkspace({
      root: workspace,
      mode: "standard",
      indexMode: "incremental",
      indexPath,
    });
    const coldMs = performance.now() - coldT;

    const warmT = performance.now();
    const second = await engine.analyzeWorkspace({
      root: workspace,
      mode: "standard",
      indexMode: "incremental",
      indexPath,
    });
    const warmMs = performance.now() - warmT;

    console.log(
      JSON.stringify(
        {
          suite,
          projects: first.bundle.projects.length,
          coldMs: Number(coldMs.toFixed(2)),
          incrementalWarmMs: Number(warmMs.toFixed(2)),
          firstIndexMisses: first.bundle.incrementalStats.indexMisses,
          secondIndexHits: second.bundle.incrementalStats.indexHits,
          uniqueIdentityCount: first.bundle.identitySummary.uniqueIdentityCount,
          hardLinkedIdentityCount: first.bundle.identitySummary.hardLinkedIdentityCount,
        },
        null,
        2,
      ),
    );
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
}

async function runPhase3Suite(suite) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), `orbit-p3-bench-${suite}-`));
  const workspace = path.join(root, "workspace");
  const dataDir = path.join(root, ".orbit-data");
  const qDir = path.join(root, ".orbit-quarantine");
  const indexPath = path.join(dataDir, "index.sqlite");
  await fs.mkdir(workspace, { recursive: true });
  await fs.mkdir(dataDir, { recursive: true });
  await fs.mkdir(qDir, { recursive: true });

  const prevDataDir = process.env.ORBIT_DATA_DIR;
  const prevQDir = process.env.ORBIT_QUARANTINE_DIR;
  process.env.ORBIT_DATA_DIR = dataDir;
  process.env.ORBIT_QUARANTINE_DIR = qDir;

  try {
    await createFixtures(workspace, "10");
    if (suite === "cleanup") {
      const planStart = performance.now();
      const plan = await planSafeCleanupForPath({
        targetPath: workspace,
        indexPath,
        options: { includeCaches: true, includeDependencies: true },
      });
      const planMs = performance.now() - planStart;

      const execStart = performance.now();
      const execRes = await applyStoredPlanById({
        planId: plan.planId,
        confirmPlanId: plan.planId,
        targetRoot: workspace,
        indexPath,
        quarantineBaseOverride: qDir,
      });
      const execMs = performance.now() - execStart;

      console.log(
        JSON.stringify(
          {
            suite,
            projects: plan.projectIds.length,
            candidates: plan.candidates.length,
            planMs: Number(planMs.toFixed(2)),
            quarantineExecuteMs: Number(execMs.toFixed(2)),
            totalQuarantinedBytes: execRes.totalQuarantinedBytes,
            confirmedPhysicalRecoveryBytes: null,
          },
          null,
          2,
        ),
      );
      return;
    }

    // hibernation suite (single-project sleep + quarantine restore)
    const projDir = path.join(workspace, "project-0000");
    const sleepPlanStart = performance.now();
    const preview = await sleepProjectDryRunOrApply({
      targetPath: projDir,
      mode: "STANDARD",
      indexPath,
      quarantineBaseOverride: qDir,
    });
    const sleepPlanMs = performance.now() - sleepPlanStart;

    const sleepExecStart = performance.now();
    const slept = await sleepProjectDryRunOrApply({
      targetPath: projDir,
      mode: "STANDARD",
      applyConfirmPlanId: preview.plan.planId,
      indexPath,
      quarantineBaseOverride: qDir,
    });
    const sleepExecMs = performance.now() - sleepExecStart;

    const qIds = slept.result.execution.outcomes
      .map((o) => o.quarantineEntry?.quarantineId)
      .filter(Boolean);

    const restoreStart = performance.now();
    await withOrbitStore(indexPath, async (store) => {
      for (const qId of qIds) {
        await restoreQuarantineEntry(store, qId);
      }
    });
    const restoreMs = performance.now() - restoreStart;

    console.log(
      JSON.stringify(
        {
          suite,
          project: "project-0000",
          sleepPlanMs: Number(sleepPlanMs.toFixed(2)),
          sleepQuarantineMs: Number(sleepExecMs.toFixed(2)),
          quarantineRestoreMs: Number(restoreMs.toFixed(2)),
          quarantinedEntries: qIds.length,
        },
        null,
        2,
      ),
    );
  } finally {
    if (prevDataDir === undefined) delete process.env.ORBIT_DATA_DIR;
    else process.env.ORBIT_DATA_DIR = prevDataDir;
    if (prevQDir === undefined) delete process.env.ORBIT_QUARANTINE_DIR;
    else process.env.ORBIT_QUARANTINE_DIR = prevQDir;
    await fs.rm(root, { recursive: true, force: true });
  }
}

function createBenchTarGz(files) {
  const blocks = [];
  for (const [relPath, raw] of Object.entries(files)) {
    const content = Buffer.isBuffer(raw) ? raw : Buffer.from(raw, "utf8");
    const hdr = Buffer.alloc(512, 0);
    hdr.write(`package/${relPath}`, 0, 100, "utf8");
    hdr.write("0000644\0", 100, 8, "ascii");
    hdr.write("0000000\0", 108, 8, "ascii");
    hdr.write("0000000\0", 116, 8, "ascii");
    hdr.write(`${content.length.toString(8).padStart(11, "0")}\0`, 124, 12, "ascii");
    hdr.write(
      `${Math.floor(Date.now() / 1000)
        .toString(8)
        .padStart(11, "0")}\0`,
      136,
      12,
      "ascii",
    );
    hdr.fill(0x20, 148, 156);
    hdr.write("0", 156, 1, "ascii");
    hdr.write("ustar\0", 257, 6, "ascii");
    hdr.write("00", 263, 2, "ascii");
    let chksum = 0;
    for (let i = 0; i < 512; i += 1) chksum += hdr[i] ?? 0;
    hdr.write(`${chksum.toString(8).padStart(6, "0")}\0 `, 148, 8, "ascii");
    blocks.push(hdr, content);
    const pad = (512 - (content.length % 512)) % 512;
    if (pad > 0) blocks.push(Buffer.alloc(pad, 0));
  }
  blocks.push(Buffer.alloc(1024, 0));
  return zlib.gzipSync(Buffer.concat(blocks));
}

async function startBenchRegistry() {
  const pkgNames = ["bench-alpha", "bench-beta", "bench-gamma"];
  const payload = Buffer.alloc(64 * 1024, 0x42);
  const tarballs = new Map();
  const manifests = new Map();
  const sha512 = (b) => `sha512-${crypto.createHash("sha512").update(b).digest("base64")}`;
  const shasum = (b) => crypto.createHash("sha1").update(b).digest("hex");

  for (const name of pkgNames) {
    tarballs.set(
      name,
      createBenchTarGz({
        "package.json": JSON.stringify({ name, version: "1.0.0", main: "index.js" }),
        "index.js": `module.exports = { name: '${name}', version: '1.0.0' };\n`,
        "bundle.bin": payload,
      }),
    );
  }

  let baseUrl = "";
  const server = http.createServer((req, res) => {
    const reqUrl = req.url ?? "/";
    for (const name of pkgNames) {
      if (reqUrl === `/${name}/-/${name}-1.0.0.tgz`) {
        res.writeHead(200, { "content-type": "application/gzip" });
        res.end(tarballs.get(name));
        return;
      }
      if (reqUrl === `/${name}`) {
        if (!manifests.has(name)) {
          const buf = tarballs.get(name);
          manifests.set(
            name,
            JSON.stringify({
              name,
              "dist-tags": { latest: "1.0.0" },
              versions: {
                "1.0.0": {
                  name,
                  version: "1.0.0",
                  main: "index.js",
                  dist: {
                    tarball: `${baseUrl}/${name}/-/${name}-1.0.0.tgz`,
                    integrity: sha512(buf),
                    shasum: shasum(buf),
                  },
                },
              },
            }),
          );
        }
        res.writeHead(200, { "content-type": "application/json" });
        res.end(manifests.get(name));
        return;
      }
    }
    res.writeHead(404, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: "Not found" }));
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  baseUrl = `http://127.0.0.1:${addr.port}`;
  return {
    url: baseUrl,
    deps: Object.fromEntries(pkgNames.map((n) => [n, "1.0.0"])),
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}

function summarizeMs(samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
  return {
    runs: samples.length,
    minMs: Number(sorted[0].toFixed(2)),
    medianMs: Number(median.toFixed(2)),
    maxMs: Number(sorted[sorted.length - 1].toFixed(2)),
  };
}

async function runPhase4Suite(suite) {
  const reg = await startBenchRegistry();
  const root = await fs.mkdtemp(path.join(os.tmpdir(), `orbit-p4-bench-${suite}-`));
  const dataDir = path.join(root, ".orbit-data");
  const qDir = path.join(root, ".orbit-quarantine");
  const stageDir = path.join(root, ".orbit-staging");
  const bakDir = path.join(root, ".orbit-backups");
  const pnpmStore = path.join(root, ".pnpm-store");
  const npmCache = path.join(root, ".npm-cache");
  const indexPath = path.join(dataDir, "index.sqlite");
  await Promise.all([
    fs.mkdir(dataDir, { recursive: true }),
    fs.mkdir(qDir, { recursive: true }),
    fs.mkdir(stageDir, { recursive: true }),
    fs.mkdir(bakDir, { recursive: true }),
    fs.mkdir(pnpmStore, { recursive: true }),
    fs.mkdir(npmCache, { recursive: true }),
  ]);

  const savedEnv = {
    ORBIT_DATA_DIR: process.env.ORBIT_DATA_DIR,
    ORBIT_QUARANTINE_DIR: process.env.ORBIT_QUARANTINE_DIR,
    ORBIT_STAGING_DIR: process.env.ORBIT_STAGING_DIR,
    ORBIT_MIGRATION_BACKUPS_DIR: process.env.ORBIT_MIGRATION_BACKUPS_DIR,
  };
  process.env.ORBIT_DATA_DIR = dataDir;
  process.env.ORBIT_QUARANTINE_DIR = qDir;
  process.env.ORBIT_STAGING_DIR = stageDir;
  process.env.ORBIT_MIGRATION_BACKUPS_DIR = bakDir;

  try {
    const resolvedPnpm = await resolveTrustedBackendExecutable("pnpm");
    const resolvedNpm = await resolveTrustedBackendExecutable("npm");
    if (!resolvedPnpm || !resolvedNpm) {
      throw new Error(
        "Both trusted pnpm and npm executables are required for Phase 04 benchmarks.",
      );
    }
    const pnpmEnv = buildSanitizedSubprocessEnv({
      backend: "pnpm",
      disableScripts: true,
      storeDir: pnpmStore,
    });
    const npmEnv = buildSanitizedSubprocessEnv({
      backend: "npm",
      disableScripts: true,
      cacheDir: npmCache,
    });

    if (suite === "install") {
      const npmColdSamples = [];
      const pnpmColdSamples = [];
      const pnpmWarmSamples = [];
      const pnpmOfflineSamples = [];

      for (let i = 0; i < 3; i += 1) {
        const dNpm = path.join(root, `npm-cold-${i}`);
        await fs.mkdir(dNpm, { recursive: true });
        await fs.writeFile(
          path.join(dNpm, "package.json"),
          JSON.stringify({ name: `npm-cold-${i}`, dependencies: reg.deps }),
        );
        const r = await runTrustedBackendCommand({
          resolved: resolvedNpm,
          args: ["install", "--ignore-scripts", "--no-audit", "--no-fund", "--registry", reg.url],
          cwd: dNpm,
          env: npmEnv,
        });
        if (r.exitCode !== 0) throw new Error(`npm cold install failed: ${r.stderr}`);
        npmColdSamples.push(r.durationMs);

        const dPnpmCold = path.join(root, `pnpm-cold-${i}`);
        const coldStore = path.join(root, `pnpm-cold-store-${i}`);
        await fs.mkdir(dPnpmCold, { recursive: true });
        await fs.mkdir(coldStore, { recursive: true });
        await fs.writeFile(
          path.join(dPnpmCold, "package.json"),
          JSON.stringify({ name: `pnpm-cold-${i}`, dependencies: reg.deps }),
        );
        const rc = await runTrustedBackendCommand({
          resolved: resolvedPnpm,
          args: [
            "install",
            "--ignore-scripts",
            "--ignore-pnpmfile",
            "--ignore-workspace",
            "--store-dir",
            coldStore,
            "--registry",
            reg.url,
          ],
          cwd: dPnpmCold,
          env: buildSanitizedSubprocessEnv({
            backend: "pnpm",
            disableScripts: true,
            storeDir: coldStore,
          }),
        });
        if (rc.exitCode !== 0) throw new Error(`pnpm cold install failed: ${rc.stderr}`);
        pnpmColdSamples.push(rc.durationMs);

        const dPnpmWarm = path.join(root, `pnpm-warm-${i}`);
        await fs.mkdir(dPnpmWarm, { recursive: true });
        await fs.writeFile(
          path.join(dPnpmWarm, "package.json"),
          JSON.stringify({ name: `pnpm-warm-${i}`, dependencies: reg.deps }),
        );
        const rw = await runTrustedBackendCommand({
          resolved: resolvedPnpm,
          args: [
            "install",
            "--ignore-scripts",
            "--ignore-pnpmfile",
            "--ignore-workspace",
            "--store-dir",
            pnpmStore,
            "--registry",
            reg.url,
          ],
          cwd: dPnpmWarm,
          env: pnpmEnv,
        });
        if (rw.exitCode !== 0) throw new Error(`pnpm warm install failed: ${rw.stderr}`);
        pnpmWarmSamples.push(rw.durationMs);

        await fs.rm(path.join(dPnpmWarm, "node_modules"), { recursive: true, force: true });
        const ro = await runTrustedBackendCommand({
          resolved: resolvedPnpm,
          args: [
            "install",
            "--offline",
            "--frozen-lockfile",
            "--ignore-scripts",
            "--ignore-pnpmfile",
            "--ignore-workspace",
            "--store-dir",
            pnpmStore,
            "--registry",
            reg.url,
          ],
          cwd: dPnpmWarm,
          env: pnpmEnv,
        });
        if (ro.exitCode !== 0) throw new Error(`pnpm offline install failed: ${ro.stderr}`);
        pnpmOfflineSamples.push(ro.durationMs);
      }

      console.log(
        JSON.stringify(
          {
            suite,
            environment: {
              platform: process.platform,
              arch: process.arch,
              nodeVersion: process.version,
              scriptsDisabled: true,
              registry: "local-in-process-http-mock",
              packageCount: Object.keys(reg.deps).length,
              payloadPerPackageBytes: 64 * 1024,
            },
            npmCold: summarizeMs(npmColdSamples),
            pnpmCold: summarizeMs(pnpmColdSamples),
            pnpmWarmSharedStore: summarizeMs(pnpmWarmSamples),
            pnpmOfflineFrozen: summarizeMs(pnpmOfflineSamples),
          },
          null,
          2,
        ),
      );
      return;
    }

    if (suite === "sharing") {
      const npmDirs = [];
      const pnpmDirs = [];
      for (let i = 0; i < 4; i += 1) {
        const dNpm = path.join(root, `share-npm-${i}`);
        const dPnpm = path.join(root, `share-pnpm-${i}`);
        await Promise.all([
          fs.mkdir(dNpm, { recursive: true }),
          fs.mkdir(dPnpm, { recursive: true }),
        ]);
        await fs.writeFile(
          path.join(dNpm, "package.json"),
          JSON.stringify({ name: `share-npm-${i}`, dependencies: reg.deps }),
        );
        await fs.writeFile(
          path.join(dPnpm, "package.json"),
          JSON.stringify({ name: `share-pnpm-${i}`, dependencies: reg.deps }),
        );
        const rn = await runTrustedBackendCommand({
          resolved: resolvedNpm,
          args: ["install", "--ignore-scripts", "--no-audit", "--no-fund", "--registry", reg.url],
          cwd: dNpm,
          env: npmEnv,
        });
        if (rn.exitCode !== 0) throw new Error(`npm sharing install failed: ${rn.stderr}`);
        const rp = await runTrustedBackendCommand({
          resolved: resolvedPnpm,
          args: [
            "install",
            "--ignore-scripts",
            "--ignore-pnpmfile",
            "--ignore-workspace",
            "--store-dir",
            pnpmStore,
            "--registry",
            reg.url,
          ],
          cwd: dPnpm,
          env: pnpmEnv,
        });
        if (rp.exitCode !== 0) throw new Error(`pnpm sharing install failed: ${rp.stderr}`);
        npmDirs.push(dNpm);
        pnpmDirs.push(dPnpm);
      }

      const npmShare = await measureDependencySharing({
        projectId: null,
        scopePath: root,
        projectDirs: npmDirs,
        backend: "npm",
        storePath: null,
      });
      const pnpmShare = await measureDependencySharing({
        projectId: null,
        scopePath: root,
        projectDirs: pnpmDirs,
        backend: "pnpm",
        storePath: pnpmStore,
      });

      console.log(
        JSON.stringify(
          {
            suite,
            projectsPerBackend: 4,
            packageCount: Object.keys(reg.deps).length,
            payloadPerPackageBytes: 64 * 1024,
            npm: {
              sharingState: npmShare.sharingState,
              totalLogicalBytes: npmShare.totalLogicalBytes,
              uniqueIdentityBytes: npmShare.uniqueIdentityBytes,
              allocatedBytes: npmShare.allocatedBytes,
              sharedFileCount: npmShare.sharedFileCount,
            },
            pnpm: {
              sharingState: pnpmShare.sharingState,
              totalLogicalBytes: pnpmShare.totalLogicalBytes,
              uniqueIdentityBytes: pnpmShare.uniqueIdentityBytes,
              allocatedBytes: pnpmShare.allocatedBytes,
              sharedFileCount: pnpmShare.sharedFileCount,
              externalLinkCount: pnpmShare.externalLinkCount,
            },
          },
          null,
          2,
        ),
      );
      return;
    }

    // migration suite
    const migDir = path.join(root, "mig-app");
    await fs.mkdir(migDir, { recursive: true });
    await fs.writeFile(
      path.join(migDir, "package.json"),
      JSON.stringify({ name: "mig-app", version: "1.0.0", dependencies: reg.deps }),
    );
    const rn = await runTrustedBackendCommand({
      resolved: resolvedNpm,
      args: ["install", "--ignore-scripts", "--no-audit", "--no-fund", "--registry", reg.url],
      cwd: migDir,
      env: npmEnv,
    });
    if (rn.exitCode !== 0)
      throw new Error(`npm setup for migration benchmark failed: ${rn.stderr}`);

    const scan = await scanProjects({ root: migDir, measureStorage: true });
    const proj = scan.projects[0];
    if (!proj) throw new Error("Failed to discover benchmark migration project.");

    await withOrbitStore(indexPath, async (store) => {
      const tPlan = performance.now();
      const plan = await createMigrationPlan(store, { project: proj, explicitStoreDir: pnpmStore });
      const planMs = performance.now() - tPlan;

      const tStage = performance.now();
      await stageMigrationInIsolation(store, {
        plan,
        project: proj,
        explicitStoreDir: pnpmStore,
        registryUrl: reg.url,
      });
      const stageMs = performance.now() - tStage;

      const refreshed = store.phase4.getMigrationPlan(plan.migrationPlanId);
      const tApply = performance.now();
      const migRes = await executeAuthorizedMigration(store, {
        plan: refreshed,
        project: proj,
        confirmPlanId: refreshed.migrationPlanId,
        allowCriticalDiff: true,
        explicitStoreDir: pnpmStore,
        quarantineBaseOverride: qDir,
        registryUrl: reg.url,
      });
      const applyMs = performance.now() - tApply;

      const tRollback = performance.now();
      const rbRes = await rollbackMigration(store, {
        migrationId: migRes.migrationId,
        projectPath: migDir,
        quarantineBaseOverride: qDir,
      });
      const rollbackMs = performance.now() - tRollback;

      console.log(
        JSON.stringify(
          {
            suite,
            packageCount: Object.keys(reg.deps).length,
            scriptsDisabled: true,
            planMs: Number(planMs.toFixed(2)),
            stageImportAndInstallMs: Number(stageMs.toFixed(2)),
            applyBackupQuarantineInstallMs: Number(applyMs.toFixed(2)),
            rollbackMs: Number(rollbackMs.toFixed(2)),
            migrationStatus: migRes.status,
            rollbackStatus: rbRes.status,
          },
          null,
          2,
        ),
      );
    });
  } finally {
    for (const [k, v] of Object.entries(savedEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    await reg.close();
    await fs.rm(root, { recursive: true, force: true });
  }
}

async function runPhase5CompareSuite() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "orbit-p5-compare-"));
  try {
    await createFixtures(root, "100");

    const tsStart = performance.now();
    const tsResult = await scanProjects({
      root,
      maxDepth: 6,
      concurrency: 4,
      measureStorage: true,
    });
    const tsMs = performance.now() - tsStart;

    const binRes = await resolveNativeEngineBinary();
    let rust = null;
    if (binRes.available && binRes.binaryPath) {
      const rStart = performance.now();
      const resp = await invokeNativeEngineStdio({
        binaryPath: binRes.binaryPath,
        command: "scan.run",
        payload: {
          roots: [root],
          maxDepth: 6,
          excludeDirs: [],
          measureStorage: true,
          followSymlinks: false,
          profile: "BALANCED",
        },
      });
      const rustMs = performance.now() - rStart;
      rust = {
        available: true,
        binaryPath: binRes.binaryPath,
        ok: resp.ok,
        wallMs: Number(rustMs.toFixed(2)),
        projectsDiscovered: resp.ok && resp.result ? resp.result.projects.length : null,
      };
    } else {
      rust = {
        available: false,
        reason: binRes.reason,
        wallMs: null,
        projectsDiscovered: null,
      };
    }

    console.log(
      JSON.stringify(
        {
          suite: "compare",
          fixture: "100 synthetic projects (300 files)",
          environment: {
            platform: process.platform,
            arch: process.arch,
            nodeVersion: process.version,
            logicalCpus: os.cpus().length,
          },
          typescript: {
            wallMs: Number(tsMs.toFixed(2)),
            projectsDiscovered: tsResult.projects.length,
          },
          rustNative: rust,
        },
        null,
        2,
      ),
    );
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
}

async function main() {
  const { scenario, suite } = parseArgs(process.argv.slice(2));
  if (suite === "compare") {
    await runPhase5CompareSuite();
    return;
  }
  if (suite === "install" || suite === "sharing" || suite === "migration") {
    await runPhase4Suite(suite);
    return;
  }
  if (suite === "cleanup" || suite === "hibernation") {
    await runPhase3Suite(suite);
    return;
  }
  if (suite !== "scanner") {
    await runPhase2Suite(suite);
    return;
  }

  const root = await fs.mkdtemp(path.join(os.tmpdir(), `orbit-bench-${scenario}-`));
  try {
    await createFixtures(root, scenario);

    const rssBefore = process.memoryUsage().rss;
    const coldStart = performance.now();
    const coldResult = await scanProjects({
      root,
      maxDepth: 6,
      concurrency: 8,
      measureStorage: true,
    });
    const coldMs = performance.now() - coldStart;

    const warmStart = performance.now();
    const warmResult = await scanProjects({
      root,
      maxDepth: 6,
      concurrency: 8,
      measureStorage: true,
    });
    const warmMs = performance.now() - warmStart;
    const rssAfter = process.memoryUsage().rss;

    console.log(
      JSON.stringify(
        {
          scenario,
          environment: {
            platform: process.platform,
            arch: process.arch,
            nodeVersion: process.version,
            cpuCount: os.cpus().length,
          },
          coldMs: Number(coldMs.toFixed(2)),
          warmMs: Number(warmMs.toFixed(2)),
          rssDeltaBytes: Math.max(0, rssAfter - rssBefore),
          projectsDiscovered: coldResult.projects.length,
          filesInspected: coldResult.storageReport.fileCount ?? 0,
          directoriesInspected: coldResult.storageReport.directoryCount ?? 0,
          errors: coldResult.errors.length + warmResult.errors.length,
        },
        null,
        2,
      ),
    );
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
