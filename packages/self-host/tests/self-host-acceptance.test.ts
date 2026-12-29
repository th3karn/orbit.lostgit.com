import crypto from "node:crypto";
import fs from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { LocalPrivateObjectStorageProvider } from "@orbit/artifact-storage";
import type { BuildSpec } from "@orbit/build-contracts";
import { SharedBuildCoordinator, executeWorkerBuild } from "@orbit/build-worker";
import {
  OperatorEnrollmentService,
  SELF_HOST_SCHEMA_VERSION,
  createEncryptedBackup,
  drainWorkerAndSweepOrphans,
  initializeSelfHostConfig,
  loadSelfHostConfig,
  measureStorageByClass,
  planCacheEvictionDryRun,
  redactSecrets,
  restoreEncryptedBackup,
  runSafeUpgrade,
  runSelfHostDoctor,
  sanitizeConfigForDisplay,
} from "@orbit/self-host";

function makeBuildSpec(overrides: {
  tenantId: string;
  idempotencyKey: string;
  lockfileDigest?: string;
}): BuildSpec {
  return {
    specVersion: "1.0.0",
    idempotencyKey: overrides.idempotencyKey,
    tenantId: overrides.tenantId,
    workspaceId: "ws_selfhost_01",
    projectId: "prj_demo_01",
    actorUserId: "usr_owner_01",
    trustClass: "studio-saved",
    source: {
      kind: "studio-snapshot",
      snapshotId: "snap_rev_1",
      revisionDigest: "a".repeat(64),
      projectRoot: ".",
    },
    target: {
      framework: "typescript",
      workspaceMember: ".",
      taskName: "build",
      declaredScript: "build",
    },
    runtime: {
      imageDigest: "sha256:0000000000000000000000000000000000000000000000000000000000000001",
      os: "linux",
      arch: "x64",
      nodeVersion: "22.14.0",
      nodeAbi: "127",
      packageManager: "pnpm",
      packageManagerVersion: "10.0.0",
    },
    installation: {
      lockfileDigest: overrides.lockfileDigest ?? "sha256:lock_v1",
      installFlags: ["--frozen-lockfile"],
      patchesDigest: "none",
      ignoreScripts: true,
    },
    environment: {
      publicBuildEnv: {},
      secretReferenceNames: [],
    },
    execution: {
      profileId: "STANDARD",
      timeoutSeconds: 120,
      maxLogBytes: 5 * 1024 * 1024,
      maxArtifactBytes: 256 * 1024 * 1024,
      networkPolicy: "none",
    },
    outputs: {
      declaredPaths: ["dist/index.js"],
      artifactKind: "library-dist",
      includeSourceMaps: false,
      retentionDays: 30,
    },
    cache: {
      mode: "read-write",
      deterministicEligible: true,
      dependencyCacheEnabled: true,
      frameworkCacheEnabled: true,
      outputCacheEnabled: true,
    },
  };
}

let tempRoot: string;

beforeEach(async () => {
  // Intentionally include a space in the path to verify space-safe handling.
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "orbit phase13 "));
});

afterEach(async () => {
  await fs.rm(tempRoot, { recursive: true, force: true }).catch(() => undefined);
});

describe("Orbit Phase 13 — Self-Hosting, Recovery & Storage Gates", () => {
  it("Fresh install + idempotent re-init preserves secrets & data and doctor never leaks secrets", async () => {
    const configPath = path.join(tempRoot, "cfg", "orbit.selfhost.json");
    const dataDir = path.join(tempRoot, "install one", "data");
    const backupDir = path.join(tempRoot, "install one", "backups");
    const backupKeyFile = path.join(tempRoot, "keys", "backup.key");

    const first = await initializeSelfHostConfig({
      installationId: "orbit-test-1",
      configPath,
      dataDir,
      backupDir,
      backupKeyFile,
      mode: "local-dev",
    });
    expect(first.created).toBe(true);
    expect(first.keyCreated).toBe(true);
    expect(first.file.config.publicRegistrationEnabled).toBe(false);
    expect(first.file.config.untrustedExecutionEnabled).toBe(false);

    // Save a sentinel file to prove repeat init preserves data.
    const sentinel = path.join(dataDir, "studio-files", "keep.txt");
    await fs.writeFile(sentinel, "preserve-me", "utf8");

    const second = await initializeSelfHostConfig({
      installationId: "orbit-test-1",
      configPath,
      dataDir,
      backupDir,
      backupKeyFile,
      mode: "local-dev",
    });
    expect(second.created).toBe(false);
    expect(second.keyCreated).toBe(false);
    expect(second.file.secrets.jwtSecret).toBe(first.file.secrets.jwtSecret);
    expect(second.file.secrets.postgresPassword).toBe(first.file.secrets.postgresPassword);
    expect(await fs.readFile(sentinel, "utf8")).toBe("preserve-me");

    const loaded = await loadSelfHostConfig(configPath);
    const display = JSON.stringify(sanitizeConfigForDisplay(loaded));
    expect(display).not.toContain(loaded.secrets.jwtSecret);
    expect(display).not.toContain(loaded.secrets.postgresPassword);

    const doctor = await runSelfHostDoctor({ configFile: loaded, checkPorts: false });
    expect(doctor.ok).toBe(true);
    expect(doctor.pathContainsSpaces).toBe(true);
    expect(JSON.stringify(doctor)).not.toContain(loaded.secrets.jwtSecret);

    const redacted = redactSecrets(
      `POSTGRES_PASSWORD=${loaded.secrets.postgresPassword} Bearer abc123SECRET postgres://user:topsecret@db:5432/orbit`,
      [loaded.secrets.postgresPassword],
    );
    expect(redacted).not.toContain(loaded.secrets.postgresPassword);
    expect(redacted).not.toContain("topsecret");
    expect(redacted).not.toContain("abc123SECRET");
  });

  it("Enrollment allows only one winner under concurrent claims and blocks replay or expiry", async () => {
    const enrollment = new OperatorEnrollmentService("orbit-test-enroll");
    const { rawToken } = enrollment.issueToken(10_000, 1_000);

    // Concurrent claims: exactly one wins.
    const results = await Promise.all([
      enrollment.claim({
        rawToken,
        installationId: "orbit-test-enroll",
        userId: "user-a",
        now: 2_000,
      }),
      enrollment.claim({
        rawToken,
        installationId: "orbit-test-enroll",
        userId: "user-b",
        now: 2_000,
      }),
    ]);
    const winners = results.filter((r) => r.ok);
    expect(winners).toHaveLength(1);
    const winnerId = winners[0]?.operatorUserId ?? "";
    expect(enrollment.isInstanceOperator(winnerId)).toBe(true);
    const loserId = winnerId === "user-a" ? "user-b" : "user-a";
    expect(enrollment.isInstanceOperator(loserId)).toBe(false);

    // Replay fails.
    const replay = await enrollment.claim({
      rawToken,
      installationId: "orbit-test-enroll",
      userId: "user-c",
      now: 2_500,
    });
    expect(replay.ok).toBe(false);
    expect(replay.code).toBe("ALREADY_CLAIMED");

    // Expired token fails.
    const expEnrollment = new OperatorEnrollmentService("orbit-test-exp");
    const exp = expEnrollment.issueToken(1_000, 1_000);
    const expClaim = await expEnrollment.claim({
      rawToken: exp.rawToken,
      installationId: "orbit-test-exp",
      userId: "user-x",
      now: 5_000,
    });
    expect(expClaim.ok).toBe(false);
    expect(expClaim.code).toBe("EXPIRED");
  });

  it("Full acceptance story: Studio save -> build -> worker reuse -> drain/orphan sweep -> encrypted backup -> restore into empty install -> tenant isolation", async () => {
    const srcConfigPath = path.join(tempRoot, "src-cfg.json");
    const srcDataDir = path.join(tempRoot, "src-data");
    const srcBackupDir = path.join(tempRoot, "src-backups");
    const keyFile = path.join(tempRoot, "shared-backup.key");

    const init = await initializeSelfHostConfig({
      installationId: "orbit-primary",
      configPath: srcConfigPath,
      dataDir: srcDataDir,
      backupDir: srcBackupDir,
      backupKeyFile: keyFile,
    });

    // Save Studio project file into durable studio-files volume.
    const studioFile = path.join(srcDataDir, "studio-files", "org-a", "app", "src", "index.ts");
    await fs.mkdir(path.dirname(studioFile), { recursive: true });
    const studioSource = Buffer.from('export const greeting = "hello orbit phase 13";\n', "utf8");
    await fs.writeFile(studioFile, studioSource);

    // Build with Worker A (cold MISS) and reuse on Worker B (warm HIT).
    const storage = new LocalPrivateObjectStorageProvider(path.join(srcDataDir, "objects"));
    const coordinator = new SharedBuildCoordinator(storage);
    const specA = makeBuildSpec({ tenantId: "org-a", idempotencyKey: "build-org-a-001" });

    const buildA = await executeWorkerBuild(coordinator, {
      workerId: "worker-a",
      workerRoot: path.join(tempRoot, "worker-a"),
      spec: specA,
      sourceFiles: [{ path: "src/index.ts", content: studioSource }],
      configDigest: "sha256:cfg_v1",
      compileFn: async () => [
        {
          relativePath: "dist/index.js",
          content: Buffer.from(`// built\n${studioSource.toString("utf8")}`),
        },
      ],
    });
    expect(buildA.state).toBe("SUCCEEDED");
    expect(buildA.cacheOutcome).toBe("MISS");
    expect(buildA.compilerInvoked).toBe(true);
    expect(buildA.artifactId).not.toBeNull();
    const originalManifestSha = buildA.manifest?.manifestSha256;

    const buildB = await executeWorkerBuild(coordinator, {
      workerId: "worker-b",
      workerRoot: path.join(tempRoot, "worker-b"),
      spec: makeBuildSpec({ tenantId: "org-a", idempotencyKey: "build-org-a-002" }),
      sourceFiles: [{ path: "src/index.ts", content: studioSource }],
      configDigest: "sha256:cfg_v1",
      compileFn: async () => {
        throw new Error("Compiler must NOT run on a clean Worker B cache HIT");
      },
    });
    expect(buildB.cacheOutcome).toBe("HIT");
    expect(buildB.compilerInvoked).toBe(false);
    expect(buildB.manifest?.manifestSha256).toBe(originalManifestSha);

    // Changed dependency lockfile invalidates cache cleanly.
    const buildChanged = await executeWorkerBuild(coordinator, {
      workerId: "worker-c",
      workerRoot: path.join(tempRoot, "worker-c"),
      spec: makeBuildSpec({
        tenantId: "org-a",
        idempotencyKey: "build-org-a-003",
        lockfileDigest: "sha256:lock_v2",
      }),
      sourceFiles: [{ path: "src/index.ts", content: studioSource }],
      configDigest: "sha256:cfg_v1",
      compileFn: async () => [
        {
          relativePath: "dist/index.js",
          content: Buffer.from("// rebuilt after lockfile change\n"),
        },
      ],
    });
    expect(buildChanged.cacheOutcome).toBe("MISS");
    expect(buildChanged.invalidationCategories).toContain("lockfile");

    // Simulate worker crash leaving an incomplete staging directory, then drain & sweep.
    const orphanStage = path.join(srcDataDir, "objects", "staging", "art_orphan_crash");
    await fs.mkdir(orphanStage, { recursive: true });
    await fs.writeFile(path.join(orphanStage, "partial.bin"), Buffer.from("incomplete"));

    const drain = await drainWorkerAndSweepOrphans({
      objectsRootDir: path.join(srcDataDir, "objects"),
      activeJobIds: ["job_in_flight_1"],
      gracePeriodMs: 1000,
    });
    expect(drain.requeuedJobs).toBe(1);
    expect(drain.removedOrphanStages).toContain("art_orphan_crash");

    // Create disposable cache file and verify it is excluded from backups & dry-run eviction preserves artifacts.
    const depCacheDir = path.join(srcDataDir, "cache", "deps", "old-cache-entry");
    await fs.mkdir(depCacheDir, { recursive: true });
    await fs.writeFile(path.join(depCacheDir, "blob.bin"), Buffer.alloc(4096, 1));
    const accounting = await measureStorageByClass({
      dataDir: srcDataDir,
      cacheBudgetBytes: 1024 * 1024,
      lowDiskWarningBytes: 1024,
      freeDiskBytesOverride: 500, // simulate low disk warning
    });
    expect(accounting.lowDiskWarning).toBe(true);
    expect(accounting.backpressureActive).toBe(true);

    const evictionPlan = await planCacheEvictionDryRun({
      dataDir: srcDataDir,
      activeCacheKeys: new Set(["pinned-active-key"]),
      retainedArtifactIds: new Set([buildA.artifactId ?? ""]),
    });
    expect(evictionPlan.candidates.some((c) => c.relativePath.includes("old-cache-entry"))).toBe(
      true,
    );
    expect(
      evictionPlan.preserved.some((p) => p.relativePath === `objects/${buildA.artifactId}`),
    ).toBe(true);

    // Encrypted backup & pre-commit failure preservation.
    const backup1 = await createEncryptedBackup({
      config: init.file.config,
      schemaVersion: SELF_HOST_SCHEMA_VERSION,
    });
    expect(backup1.verified).toBe(true);
    expect(backup1.manifest.exclusions.some((e) => e.includes("cache/deps"))).toBe(true);
    expect(backup1.manifest.exclusions.some((e) => e.includes("backupKeyFile"))).toBe(true);

    await expect(
      createEncryptedBackup({
        config: init.file.config,
        failBeforeCommitForTest: true,
      }),
    ).rejects.toThrow("INJECTED_BACKUP_FAILURE");
    const latestAfterFail = JSON.parse(
      await fs.readFile(path.join(srcBackupDir, "latest.json"), "utf8"),
    ) as { backupId: string };
    expect(latestAfterFail.backupId).toBe(backup1.backupId);

    // Restore into a second EMPTY installation.
    const restoredDataDir = path.join(tempRoot, "restored-data");
    const restoredCfgPath = path.join(tempRoot, "restored-cfg.json");
    const restoredBackupDir = path.join(tempRoot, "restored-backups");
    const restore = await restoreEncryptedBackup({
      archivePath: backup1.archivePath,
      backupKeyFile: keyFile,
      targetInstallationId: "orbit-recovery-2",
      targetConfigPath: restoredCfgPath,
      targetDataDir: restoredDataDir,
      targetBackupDir: restoredBackupDir,
      expectedSchemaVersion: SELF_HOST_SCHEMA_VERSION,
    });
    expect(restore.ok).toBe(true);
    expect(restore.safeValidationMode.outboundMailEnabled).toBe(false);
    expect(restore.safeValidationMode.webhooksEnabled).toBe(false);
    expect(restore.safeValidationMode.workerClaimsEnabled).toBe(false);
    expect(restore.restoreDurationMs).toBeGreaterThanOrEqual(0);

    // Restored artifact digest matches original byte-for-byte; second org is denied access.
    const restoredStorage = new LocalPrivateObjectStorageProvider(
      path.join(restoredDataDir, "objects"),
    );
    const restoredArtifact = await restoredStorage.getVerifiedObject({
      objectId: buildA.artifactId ?? "",
      expectedTenantId: "org-a",
    });
    expect(restoredArtifact?.manifest.manifestSha256).toBe(originalManifestSha);

    const crossTenant = await restoredStorage.getVerifiedObject({
      objectId: buildA.artifactId ?? "",
      expectedTenantId: "org-b",
    });
    expect(crossTenant).toBeNull();

    // Non-empty restore destination rejected.
    await expect(
      restoreEncryptedBackup({
        archivePath: backup1.archivePath,
        backupKeyFile: keyFile,
        targetInstallationId: "orbit-recovery-fail",
        targetConfigPath: path.join(tempRoot, "fail-cfg.json"),
        targetDataDir: restoredDataDir,
        targetBackupDir: restoredBackupDir,
      }),
    ).rejects.toThrow("NON_EMPTY_TARGET");

    // Corrupted backup rejected before activation.
    const corruptPath = path.join(tempRoot, "corrupt.orbit.enc");
    const rawArchive = await fs.readFile(backup1.archivePath);
    rawArchive[rawArchive.byteLength - 1] = (rawArchive[rawArchive.byteLength - 1] ?? 0) ^ 0xff;
    await fs.writeFile(corruptPath, rawArchive);
    await expect(
      restoreEncryptedBackup({
        archivePath: corruptPath,
        backupKeyFile: keyFile,
        targetInstallationId: "orbit-recovery-corrupt",
        targetConfigPath: path.join(tempRoot, "corrupt-cfg.json"),
        targetDataDir: path.join(tempRoot, "empty-corrupt"),
        targetBackupDir: restoredBackupDir,
      }),
    ).rejects.toThrow("CORRUPT_BACKUP");

    // Wrong key rejected.
    const wrongKeyFile = path.join(tempRoot, "wrong.key");
    await fs.writeFile(wrongKeyFile, crypto.randomBytes(32).toString("hex"), "utf8");
    await expect(
      restoreEncryptedBackup({
        archivePath: backup1.archivePath,
        backupKeyFile: wrongKeyFile,
        targetInstallationId: "orbit-recovery-wrongkey",
        targetConfigPath: path.join(tempRoot, "wk-cfg.json"),
        targetDataDir: path.join(tempRoot, "empty-wk"),
        targetBackupDir: restoredBackupDir,
      }),
    ).rejects.toThrow("KEY_MISMATCH");

    // Original installation remains intact and readable.
    expect(await fs.readFile(studioFile)).toEqual(studioSource);
  });

  it("Upgrade succeeds on valid migrations and rolls back safely on injected failure", async () => {
    const cfgPath = path.join(tempRoot, "upg-cfg.json");
    const dataDir = path.join(tempRoot, "upg-data");
    const backupDir = path.join(tempRoot, "upg-backups");
    const keyFile = path.join(tempRoot, "upg.key");

    const init = await initializeSelfHostConfig({
      installationId: "orbit-upg",
      configPath: cfgPath,
      dataDir,
      backupDir,
      backupKeyFile: keyFile,
    });

    const okUpgrade = await runSafeUpgrade({
      config: init.file.config,
      targetRelease: "0.2.0",
      targetSchemaVersion: "0011_self_host_and_operations",
      migrationsToApply: ["0011_self_host_and_operations"],
    });
    expect(okUpgrade.ok).toBe(true);
    expect(okUpgrade.backupId).not.toBeNull();
    expect(okUpgrade.rolledBack).toBe(false);

    const failUpgrade = await runSafeUpgrade({
      config: init.file.config,
      targetRelease: "0.3.0",
      targetSchemaVersion: "0012_broken",
      migrationsToApply: ["0012_broken"],
      simulateMigrationFailureAt: "0012_broken",
    });
    expect(failUpgrade.ok).toBe(false);
    expect(failUpgrade.rolledBack).toBe(true);
    expect(failUpgrade.failedInstallationPreserved).toBe(true);
    expect(failUpgrade.currentSchema).toBe("0011_self_host_and_operations");
  });

  it("Doctor detects loopback port conflicts and missing secrets cleanly", async () => {
    const srv = net.createServer();
    await new Promise<void>((resolve) => srv.listen(0, "127.0.0.1", () => resolve()));
    const address = srv.address();
    const busyPort = typeof address === "object" && address ? address.port : 0;

    try {
      const cfgPath = path.join(tempRoot, "doc-cfg.json");
      const dataDir = path.join(tempRoot, "doc-data");
      const backupDir = path.join(tempRoot, "doc-backups");
      const keyFile = path.join(tempRoot, "doc.key");

      const init = await initializeSelfHostConfig({
        installationId: "orbit-doc-check",
        configPath: cfgPath,
        dataDir,
        backupDir,
        backupKeyFile: keyFile,
        proxyHttpPort: busyPort,
      });

      const report = await runSelfHostDoctor({ configFile: init.file, checkPorts: true });
      expect(report.ok).toBe(false);
      expect(report.checks.some((c) => c.id === "port.proxyHttp" && c.status === "FAIL")).toBe(
        true,
      );

      // Remove backup key and verify secret check fails loudly.
      await fs.rm(keyFile, { force: true });
      const reportNoKey = await runSelfHostDoctor({ configFile: init.file, checkPorts: false });
      expect(reportNoKey.ok).toBe(false);
      expect(reportNoKey.checks.some((c) => c.id === "config.secrets" && c.status === "FAIL")).toBe(
        true,
      );
    } finally {
      await new Promise<void>((resolve) => srv.close(() => resolve()));
    }
  });
});
