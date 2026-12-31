import { execFile } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { afterEach, describe, expect, it } from "vitest";
import {
  buildSanitizedSubprocessEnv,
  resolveTrustedBackendExecutable,
  runTrustedBackendCommand,
} from "@orbit/dependencies";
import { OrbitIndexStore } from "@orbit/indexer";
import {
  executeInstallationPlan,
  planProjectInstallation,
  verifyOfflineInIsolation,
} from "@orbit/installer";
import {
  createMigrationPlan,
  executeAuthorizedMigration,
  rollbackMigration,
  stageMigrationInIsolation,
} from "@orbit/migration";
import { scanProjects } from "@orbit/scanner";
import { measureDependencySharing } from "@orbit/shared-store";

const BIN_PATH = path.resolve(process.cwd(), "apps/cli/dist/bin.js");
const tempDirs: string[] = [];
const prevEnv = {
  ORBIT_DATA_DIR: process.env.ORBIT_DATA_DIR,
  ORBIT_QUARANTINE_DIR: process.env.ORBIT_QUARANTINE_DIR,
  ORBIT_STAGING_DIR: process.env.ORBIT_STAGING_DIR,
  ORBIT_MIGRATION_BACKUPS_DIR: process.env.ORBIT_MIGRATION_BACKUPS_DIR,
};

function createTarGz(files: Record<string, string | Buffer>): Buffer {
  const blocks: Buffer[] = [];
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
    blocks.push(hdr);
    blocks.push(content);
    const pad = (512 - (content.length % 512)) % 512;
    if (pad > 0) blocks.push(Buffer.alloc(pad, 0));
  }
  blocks.push(Buffer.alloc(1024, 0));
  return zlib.gzipSync(Buffer.concat(blocks));
}

async function startLocalMockRegistry(): Promise<{
  url: string;
  close: () => Promise<void>;
}> {
  const payload = Buffer.alloc(32 * 1024, 0x4f);
  const alphaV1 = createTarGz({
    "package.json": JSON.stringify({ name: "orbit-alpha", version: "1.0.0", main: "index.js" }),
    "index.js": "module.exports = { version: '1.0.0' };\n",
    "payload.bin": payload,
  });
  const alphaV2 = createTarGz({
    "package.json": JSON.stringify({ name: "orbit-alpha", version: "2.0.0", main: "index.js" }),
    "index.js": "module.exports = { version: '2.0.0' };\n",
    "payload.bin": payload,
  });

  const sha512 = (b: Buffer) => `sha512-${crypto.createHash("sha512").update(b).digest("base64")}`;
  const shasum = (b: Buffer) => crypto.createHash("sha1").update(b).digest("hex");

  let baseUrl = "";
  const server = http.createServer((req, res) => {
    const reqUrl = req.url ?? "/";
    if (reqUrl === "/orbit-alpha/-/orbit-alpha-1.0.0.tgz") {
      res.writeHead(200, { "content-type": "application/gzip" });
      res.end(alphaV1);
      return;
    }
    if (reqUrl === "/orbit-alpha/-/orbit-alpha-2.0.0.tgz") {
      res.writeHead(200, { "content-type": "application/gzip" });
      res.end(alphaV2);
      return;
    }
    if (reqUrl === "/orbit-alpha") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          name: "orbit-alpha",
          "dist-tags": { latest: "2.0.0" },
          versions: {
            "1.0.0": {
              name: "orbit-alpha",
              version: "1.0.0",
              main: "index.js",
              dist: {
                tarball: `${baseUrl}/orbit-alpha/-/orbit-alpha-1.0.0.tgz`,
                integrity: sha512(alphaV1),
                shasum: shasum(alphaV1),
              },
            },
            "2.0.0": {
              name: "orbit-alpha",
              version: "2.0.0",
              main: "index.js",
              dist: {
                tarball: `${baseUrl}/orbit-alpha/-/orbit-alpha-2.0.0.tgz`,
                integrity: sha512(alphaV2),
                shasum: shasum(alphaV2),
              },
            },
          },
        }),
      );
      return;
    }
    res.writeHead(404, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: "Not found" }));
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  const port = typeof addr === "object" && addr ? addr.port : 0;
  baseUrl = `http://127.0.0.1:${port}`;
  return {
    url: baseUrl,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

async function runCliBin(
  args: readonly string[],
  cwd: string,
  envOverrides: Record<string, string>,
) {
  return new Promise<{ exitCode: number; stdout: string; stderr: string }>((resolve) => {
    execFile(
      process.execPath,
      [BIN_PATH, ...args],
      {
        cwd,
        env: { ...process.env, NO_COLOR: "1", ...envOverrides },
        timeout: 30_000,
        windowsHide: true,
      },
      (err, stdout, stderr) => {
        const code =
          err && typeof (err as { code?: unknown }).code === "number"
            ? Number((err as { code?: unknown }).code)
            : 0;
        resolve({ exitCode: err ? code || 1 : 0, stdout, stderr });
      },
    );
  });
}

afterEach(async () => {
  for (const [k, v] of Object.entries(prevEnv)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) await fs.rm(dir, { recursive: true, force: true });
  }
});

describe("Phase 04 REAL npm + pnpm local-registry end-to-end integration", () => {
  it("proves real two-project pnpm hard-link sharing, multi-version isolation, offline verify, npm->pnpm migration, and exact rollback", async () => {
    const reg = await startLocalMockRegistry();
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "orbit-p4-real-"));
    tempDirs.push(root);

    const dataDir = path.join(root, ".orbit-data");
    const qDir = path.join(root, ".orbit-quarantine");
    const stageDir = path.join(root, ".orbit-staging");
    const bakDir = path.join(root, ".orbit-backups");
    const isolatedStore = path.join(root, ".pnpm-store");
    const isolatedNpmCache = path.join(root, ".npm-cache");
    const indexPath = path.join(dataDir, "index.sqlite");
    await Promise.all([
      fs.mkdir(dataDir, { recursive: true }),
      fs.mkdir(qDir, { recursive: true }),
      fs.mkdir(stageDir, { recursive: true }),
      fs.mkdir(bakDir, { recursive: true }),
      fs.mkdir(isolatedStore, { recursive: true }),
      fs.mkdir(isolatedNpmCache, { recursive: true }),
    ]);

    process.env.ORBIT_DATA_DIR = dataDir;
    process.env.ORBIT_QUARANTINE_DIR = qDir;
    process.env.ORBIT_STAGING_DIR = stageDir;
    process.env.ORBIT_MIGRATION_BACKUPS_DIR = bakDir;

    const resolvedPnpm = await resolveTrustedBackendExecutable("pnpm");
    const resolvedNpm = await resolveTrustedBackendExecutable("npm");
    expect(resolvedPnpm).not.toBeNull();
    expect(resolvedNpm).not.toBeNull();
    if (!resolvedPnpm || !resolvedNpm) return;

    const store = await OrbitIndexStore.open(indexPath);

    try {
      // 1. REAL TWO-PROJECT PNPM SHARED STORE INSTALL
      const pA = path.join(root, "pnpm-a");
      const pB = path.join(root, "pnpm-b");
      const pV2 = path.join(root, "pnpm-v2");
      await Promise.all([
        fs.mkdir(pA, { recursive: true }),
        fs.mkdir(pB, { recursive: true }),
        fs.mkdir(pV2, { recursive: true }),
      ]);
      await fs.writeFile(
        path.join(pA, "package.json"),
        JSON.stringify({ name: "pnpm-a", dependencies: { "orbit-alpha": "1.0.0" } }),
      );
      await fs.writeFile(
        path.join(pB, "package.json"),
        JSON.stringify({ name: "pnpm-b", dependencies: { "orbit-alpha": "1.0.0" } }),
      );
      await fs.writeFile(
        path.join(pV2, "package.json"),
        JSON.stringify({ name: "pnpm-v2", dependencies: { "orbit-alpha": "2.0.0" } }),
      );

      const pnpmEnv = buildSanitizedSubprocessEnv({
        backend: "pnpm",
        disableScripts: true,
        storeDir: isolatedStore,
        // Force hardlink import so macOS APFS (which defaults to CoW clonefile with distinct inodes)
        // actually exercises hard-link file identity sharing across projects.
        extraEnv: { pnpm_config_package_import_method: "hardlink" },
      });

      for (const dir of [pA, pB, pV2]) {
        const res = await runTrustedBackendCommand({
          resolved: resolvedPnpm,
          args: [
            "install",
            "--ignore-scripts",
            "--ignore-pnpmfile",
            "--ignore-workspace",
            "--config.package-import-method=hardlink",
            "--store-dir",
            isolatedStore,
            "--registry",
            reg.url,
          ],
          cwd: dir,
          env: pnpmEnv,
        });
        expect(res.exitCode, `pnpm install stderr: ${res.stderr}`).toBe(0);
      }

      // Multi-version isolation check (1.0.0 vs 2.0.0 simultaneously)
      const pkgA = JSON.parse(
        await fs.readFile(path.join(pA, "node_modules", "orbit-alpha", "package.json"), "utf8"),
      );
      const pkgV2 = JSON.parse(
        await fs.readFile(path.join(pV2, "node_modules", "orbit-alpha", "package.json"), "utf8"),
      );
      expect(pkgA.version).toBe("1.0.0");
      expect(pkgV2.version).toBe("2.0.0");

      // Measure REAL hard-link sharing across pnpm-a and pnpm-b using independent bigint lstat oracle.
      const shareRep = await measureDependencySharing({
        projectId: null,
        scopePath: root,
        projectDirs: [pA, pB],
        backend: "pnpm",
        storePath: isolatedStore,
      });
      const statPayloadA = await fs.lstat(
        path.join(pA, "node_modules", "orbit-alpha", "payload.bin"),
        { bigint: true },
      );
      const statPayloadB = await fs.lstat(
        path.join(pB, "node_modules", "orbit-alpha", "payload.bin"),
        { bigint: true },
      );
      expect(
        statPayloadA.dev === statPayloadB.dev && statPayloadA.ino === statPayloadB.ino,
        `Expected matching (dev, ino) in explicit hardlink mode on ${process.platform} ` +
          `(nlinkA=${statPayloadA.nlink}, nlinkB=${statPayloadB.nlink}, state=${shareRep.sharingState})`,
      ).toBe(true);
      expect(shareRep.sharingState).toBe("SHARED_FILE_IDENTITY_CONFIRMED");
      expect(shareRep.sharedFileCount).toBeGreaterThan(0);

      // SCENARIO 2: Default pnpm import mode verified against an independent filesystem oracle
      // (allows APFS clonefile distinct inodes truthfully while never misclassifying them as hard links).
      const pDefA = path.join(root, "pnpm-default-a");
      const pDefB = path.join(root, "pnpm-default-b");
      await Promise.all([
        fs.mkdir(pDefA, { recursive: true }),
        fs.mkdir(pDefB, { recursive: true }),
      ]);
      await fs.writeFile(
        path.join(pDefA, "package.json"),
        JSON.stringify({ name: "pnpm-default-a", dependencies: { "orbit-alpha": "1.0.0" } }),
      );
      await fs.writeFile(
        path.join(pDefB, "package.json"),
        JSON.stringify({ name: "pnpm-default-b", dependencies: { "orbit-alpha": "1.0.0" } }),
      );
      const defaultPnpmEnv = buildSanitizedSubprocessEnv({
        backend: "pnpm",
        disableScripts: true,
        storeDir: isolatedStore,
      });
      for (const dir of [pDefA, pDefB]) {
        const res = await runTrustedBackendCommand({
          resolved: resolvedPnpm,
          args: [
            "install",
            "--ignore-scripts",
            "--ignore-pnpmfile",
            "--ignore-workspace",
            "--store-dir",
            isolatedStore,
            "--registry",
            reg.url,
          ],
          cwd: dir,
          env: defaultPnpmEnv,
        });
        expect(res.exitCode, `default pnpm install stderr: ${res.stderr}`).toBe(0);
      }
      const defStatA = await fs.lstat(
        path.join(pDefA, "node_modules", "orbit-alpha", "payload.bin"),
        { bigint: true },
      );
      const defStatB = await fs.lstat(
        path.join(pDefB, "node_modules", "orbit-alpha", "payload.bin"),
        { bigint: true },
      );
      const oracleShared =
        (defStatA.dev === defStatB.dev && defStatA.ino === defStatB.ino) ||
        defStatA.nlink > 1n ||
        defStatB.nlink > 1n;
      const defaultShareRep = await measureDependencySharing({
        projectId: null,
        scopePath: root,
        projectDirs: [pDefA, pDefB],
        backend: "pnpm",
        storePath: isolatedStore,
      });
      expect(defaultShareRep.sharingState).toBe(
        oracleShared ? "SHARED_FILE_IDENTITY_CONFIRMED" : "DISTINCT_FILE_IDENTITIES",
      );

      // SCENARIO 3: Distinct files with identical content MUST NEVER be reported as hard-link shared.
      const copyA = path.join(root, "copy-a");
      const copyB = path.join(root, "copy-b");
      await Promise.all([
        fs.mkdir(path.join(copyA, "node_modules", "same-bytes"), { recursive: true }),
        fs.mkdir(path.join(copyB, "node_modules", "same-bytes"), { recursive: true }),
      ]);
      const identicalBytes = Buffer.alloc(16 * 1024, 0x5a);
      await fs.writeFile(
        path.join(copyA, "node_modules", "same-bytes", "data.bin"),
        identicalBytes,
      );
      await fs.writeFile(
        path.join(copyB, "node_modules", "same-bytes", "data.bin"),
        identicalBytes,
      );
      const copyShareRep = await measureDependencySharing({
        projectId: null,
        scopePath: root,
        projectDirs: [copyA, copyB],
        backend: "npm",
        storePath: null,
      });
      expect(copyShareRep.sharingState).toBe("DISTINCT_FILE_IDENTITIES");
      expect(copyShareRep.sharedFileCount).toBe(0);

      // REAL isolated offline install verification
      const scanPnpm = await scanProjects({ root: pA, measureStorage: false });
      const projA = scanPnpm.projects[0];
      expect(projA).toBeDefined();
      if (!projA) return;
      const offlineRes = await verifyOfflineInIsolation(projA, {
        store,
        explicitStoreDir: isolatedStore,
        extraEnv: { pnpm_config_registry: reg.url },
      });
      expect(offlineRes.state).toBe("OFFLINE_INSTALL_VERIFIED");

      // REAL Orbit install engine on pnpm-a (frozen + offline)
      const instPlan = await planProjectInstallation(projA, {
        dryRun: false,
        frozen: true,
        offline: true,
        explicitStoreDir: isolatedStore,
      });
      const instRes = await executeInstallationPlan(instPlan, {
        store,
        extraEnv: { pnpm_config_registry: reg.url },
      });
      expect(instRes.success).toBe(true);
      expect(instRes.strategy).toBe("PNPM_OFFLINE");

      // 2. REAL NPM -> PNPM STAGED MIGRATION + ROLLBACK
      const npmDir = path.join(root, "npm-app");
      await fs.mkdir(path.join(npmDir, "src"), { recursive: true });
      await fs.writeFile(
        path.join(npmDir, "package.json"),
        JSON.stringify({
          name: "npm-app",
          version: "1.0.0",
          dependencies: { "orbit-alpha": "1.0.0" },
        }),
      );
      await fs.writeFile(path.join(npmDir, ".env"), "SECRET_VAL=keep_untouched\n");
      await fs.writeFile(path.join(npmDir, "src", "index.js"), "console.log('hi');\n");

      const npmEnv = buildSanitizedSubprocessEnv({
        backend: "npm",
        disableScripts: true,
        cacheDir: isolatedNpmCache,
      });
      const npmInstall = await runTrustedBackendCommand({
        resolved: resolvedNpm,
        args: ["install", "--ignore-scripts", "--no-audit", "--no-fund", "--registry", reg.url],
        cwd: npmDir,
        env: npmEnv,
      });
      expect(npmInstall.exitCode).toBe(0);
      const origLockContent = await fs.readFile(path.join(npmDir, "package-lock.json"), "utf8");

      const scanNpm = await scanProjects({ root: npmDir, measureStorage: true });
      const npmProj = scanNpm.projects[0];
      expect(npmProj).toBeDefined();
      if (!npmProj) return;

      const migPlan = await createMigrationPlan(store, {
        project: npmProj,
        explicitStoreDir: isolatedStore,
      });
      const staged = await stageMigrationInIsolation(store, {
        plan: migPlan,
        project: npmProj,
        explicitStoreDir: isolatedStore,
        registryUrl: reg.url,
      });
      expect(staged.installSuccess).toBe(true);

      // Source project MUST be untouched during staging (no pnpm-lock.yaml yet!)
      await expect(fs.lstat(path.join(npmDir, "pnpm-lock.yaml"))).rejects.toThrow();

      // Apply authorized migration -> real pnpm-lock.yaml + final real-location install
      const refreshedPlan = store.phase4.getMigrationPlan(migPlan.migrationPlanId);
      expect(refreshedPlan?.status).toBe("STAGED");
      if (!refreshedPlan) return;
      const migResult = await executeAuthorizedMigration(store, {
        plan: refreshedPlan,
        project: npmProj,
        confirmPlanId: refreshedPlan.migrationPlanId,
        allowCriticalDiff: true,
        explicitStoreDir: isolatedStore,
        quarantineBaseOverride: qDir,
        registryUrl: reg.url,
      });
      expect(migResult.status).toBe("COMPLETED");
      expect(migResult.rollbackLevel).toBe("EXACT_DEPENDENCY_RECOVERY_AVAILABLE");
      expect(await fs.readFile(path.join(npmDir, ".env"), "utf8")).toBe(
        "SECRET_VAL=keep_untouched\n",
      );

      // Post-migration edit conflict MUST block rollback
      const appliedLock = await fs.readFile(path.join(npmDir, "pnpm-lock.yaml"), "utf8");
      await fs.writeFile(path.join(npmDir, "pnpm-lock.yaml"), `${appliedLock}\n# user edit\n`);
      const blockedRb = await rollbackMigration(store, {
        migrationId: migResult.migrationId,
        projectPath: npmDir,
        quarantineBaseOverride: qDir,
      });
      expect(blockedRb.status).toBe("BLOCKED");
      expect(blockedRb.conflictingFiles).toContain("pnpm-lock.yaml");

      // Restore unmodified pnpm-lock.yaml -> clean rollback recovers exact original package-lock.json & node_modules
      await fs.writeFile(path.join(npmDir, "pnpm-lock.yaml"), appliedLock);
      const okRb = await rollbackMigration(store, {
        migrationId: migResult.migrationId,
        projectPath: npmDir,
        quarantineBaseOverride: qDir,
      });
      expect(okRb.status).toBe("ROLLED_BACK");
      expect(okRb.quarantineRestored).toBe(true);
      expect(await fs.readFile(path.join(npmDir, "package-lock.json"), "utf8")).toBe(
        origLockContent,
      );

      // 3. Verify compiled CLI Phase 04 commands against temp fixture
      const cliEnv = {
        ORBIT_DATA_DIR: dataDir,
        ORBIT_QUARANTINE_DIR: qDir,
        ORBIT_INDEX_PATH: indexPath,
      };
      const capsRes = await runCliBin(["store", "capabilities", pA, "--json"], root, cliEnv);
      expect(capsRes.exitCode).toBe(0);
      const optRes = await runCliBin(["optimize", root, "--json"], root, cliEnv);
      expect(optRes.exitCode).toBe(0);
      const graphRes = await runCliBin(
        ["graph", pA, "--package", "orbit-alpha", "--json"],
        root,
        cliEnv,
      );
      expect(graphRes.exitCode).toBe(0);
      const shareCli = await runCliBin(
        ["sharing", pA, "--store-dir", isolatedStore, "--json"],
        root,
        cliEnv,
      );
      expect(shareCli.exitCode).toBe(0);
    } finally {
      await store.close();
      await reg.close();
    }
  }, 60_000);
});
