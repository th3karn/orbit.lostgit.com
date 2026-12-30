#!/usr/bin/env node
/**
 * Orbit Self-Host Operator CLI (cross-platform Node.js, argument arrays only).
 * Supports: init, doctor, up, status, logs, backup, restore, upgrade, down.
 * Never prints secrets or removes persistent volumes automatically.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  DEFAULT_PORT_INVENTORY,
  DEFAULT_VOLUME_INVENTORY,
  OperatorEnrollmentService,
  SELF_HOST_RELEASE,
  SELF_HOST_SCHEMA_VERSION,
  createEncryptedBackup,
  initializeSelfHostConfig,
  loadSelfHostConfig,
  measureStorageByClass,
  readInstallationState,
  redactSecrets,
  restoreEncryptedBackup,
  runSafeUpgrade,
  runSelfHostDoctor,
  sanitizeConfigForDisplay,
} from "../../packages/self-host/dist/index.js";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const DEFAULT_HOME = path.join(os.homedir(), ".orbit-selfhost");

function parseArgs(argv) {
  const positionals = [];
  const flags = new Map();
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === "--") continue;
    if (token.startsWith("--")) {
      const eq = token.indexOf("=");
      if (eq !== -1) {
        flags.set(token.slice(2, eq), token.slice(eq + 1));
      } else {
        const next = argv[i + 1];
        if (next && !next.startsWith("--")) {
          flags.set(token.slice(2), next);
          i += 1;
        } else {
          flags.set(token.slice(2), "true");
        }
      }
    } else {
      positionals.push(token);
    }
  }
  return { command: positionals[0] ?? "help", flags };
}

function flagStr(flags, name, fallback) {
  return flags.get(name) ?? fallback;
}

function flagBool(flags, name) {
  return flags.get(name) === "true";
}

function printJson(obj) {
  process.stdout.write(`${JSON.stringify(obj, null, 2)}\n`);
}

function hasDocker() {
  const res = spawnSync("docker", ["version", "--format", "{{.Server.Version}}"], {
    encoding: "utf8",
    stdio: "pipe",
  });
  return res.status === 0;
}

function composeFilesFor(config) {
  const baseDir = path.join(REPO_ROOT, "infra", "self-host");
  const files = ["-f", path.join(baseDir, "docker-compose.yml")];
  files.push(
    "-f",
    path.join(
      baseDir,
      config.mode === "single-server" ? "docker-compose.linux.yml" : "docker-compose.local.yml",
    ),
  );
  files.push(
    "-f",
    path.join(
      baseDir,
      config.authMode === "external-supabase"
        ? "docker-compose.external-supabase.yml"
        : "docker-compose.supabase.yml",
    ),
  );
  return files;
}

function printHelp() {
  process.stdout.write(`Orbit Self-Host Operator CLI

Usage: pnpm selfhost:<command> -- [options]

Commands:
  init      Generate isolated config outside VCS & backup key (idempotent)
  doctor    Verify runtime, URLs, secrets, ports, storage & providers
  up        Start Compose stack (retains data; safe to rerun) & show enrollment instructions
  status    Show service state, release, schema version, storage classes & last restore
  logs      Show bounded, redacted logs (--service <name> --tail <n>)
  backup    Create verified AES-256-GCM encrypted backup (--dry-run supported)
  restore   Restore into an explicit empty directory (--backup <path> --dest <dir> --key-file <path>)
  upgrade   Backup, run migrations under lock, and roll back on failure (--target-version <v>)
  down      Stop Compose stack while retaining all persistent volumes

Common flags:
  --id <id>         Installation ID (default: orbit-local)
  --config <path>   Path to config JSON (default: ~/.orbit-selfhost/<id>/config.json)
  --mode <mode>     local-dev | single-server
  --auth <mode>     local-supabase | external-supabase
  --storage <mode>  local-private | s3-r2
  --base-url <url>  Public or loopback base URL
  --dry-run         Preview action without mutating state
  --json            Stable machine-readable output (secrets redacted)
`);
}

async function main() {
  const { command, flags } = parseArgs(process.argv.slice(2));
  const json = flagBool(flags, "json");
  const dryRun = flagBool(flags, "dry-run");
  const installationId = flagStr(flags, "id", process.env.ORBIT_INSTALLATION_ID ?? "orbit-local");
  const installRoot = path.join(DEFAULT_HOME, installationId);
  const configPath = path.resolve(flagStr(flags, "config", path.join(installRoot, "config.json")));
  const dataDir = path.resolve(flagStr(flags, "data-dir", path.join(installRoot, "data")));
  const backupDir = path.resolve(flagStr(flags, "backup-dir", path.join(installRoot, "backups")));
  const backupKeyFile = path.resolve(
    flagStr(flags, "key-file", path.join(installRoot, "keys", "backup.key")),
  );

  if (command === "help" || flagBool(flags, "help")) {
    printHelp();
    return;
  }

  if (command === "init") {
    const res = await initializeSelfHostConfig({
      installationId,
      configPath,
      dataDir,
      backupDir,
      backupKeyFile,
      mode: flagStr(flags, "mode", "local-dev"),
      authMode: flagStr(flags, "auth", "local-supabase"),
      storageBackend: flagStr(flags, "storage", "local-private"),
      baseUrl: flagStr(flags, "base-url", undefined),
      previewOrigin: flagStr(flags, "preview-origin", null),
    });
    const out = {
      ok: true,
      created: res.created,
      keyCreated: res.keyCreated,
      configPath,
      ...sanitizeConfigForDisplay(res.file),
      note: res.created
        ? "Generated new secrets outside version control. Back up backupKeyFile separately from backup archives."
        : "Existing installation detected; preserved all keys, secrets, and data.",
    };
    if (json) printJson(out);
    else {
      process.stdout.write(
        `${res.created ? "Initialized" : "Preserved"} Orbit self-host installation "${res.file.config.installationId}"\n` +
          `  Config     : ${configPath}\n` +
          `  Data dir   : ${res.file.config.dataDir}\n` +
          `  Backup dir : ${res.file.config.backupDir}\n` +
          `  Key ID     : ${res.file.secrets.backupKeyId} (stored separately at ${res.file.config.backupKeyFile})\n` +
          `  Next step  : pnpm selfhost:doctor -- --config "${configPath}"\n`,
      );
    }
    return;
  }

  const configFile = await loadSelfHostConfig(configPath).catch(() => null);
  if (!configFile) {
    const msg = `No configuration found at "${configPath}". Run pnpm selfhost:init first.`;
    if (json) printJson({ ok: false, error: "CONFIG_MISSING", message: msg });
    else process.stderr.write(`ERROR: ${msg}\n`);
    process.exitCode = 1;
    return;
  }
  const knownSecrets = Object.values(configFile.secrets);

  if (command === "doctor") {
    const report = await runSelfHostDoctor({
      configFile,
      checkPorts: !flagBool(flags, "skip-ports"),
      requireDocker: flagBool(flags, "require-docker"),
    });
    if (json) printJson(report);
    else {
      process.stdout.write(
        `Orbit Self-Host Doctor — ${report.installationId} (${report.platform}, ${report.cpus} CPUs, ${report.memoryGiB} GiB RAM)\n`,
      );
      for (const c of report.checks) {
        process.stdout.write(`  [${c.status}] ${c.id}: ${c.summary}\n`);
        if (c.remedy) process.stdout.write(`           Remedy: ${c.remedy}\n`);
      }
      process.stdout.write(
        `\nResult: ${report.ok ? "OK" : "BLOCKED"} (${report.blockingFailures} blocking, ${report.warnings} warnings)\n`,
      );
    }
    if (!report.ok) process.exitCode = 1;
    return;
  }

  if (command === "up") {
    const enrollment = new OperatorEnrollmentService(configFile.config.installationId);
    const { rawToken, record } = enrollment.issueToken(15 * 60 * 1000);
    if (!hasDocker()) {
      const msg =
        "Docker daemon is unavailable on this host. Container stack was NOT started. " +
        "Install Docker Desktop (WSL2) on Windows or Docker Engine on Linux.";
      const out = {
        ok: false,
        status: "BLOCKED",
        reason: "DOCKER_UNAVAILABLE",
        message: msg,
        localUrl: configFile.config.baseUrl,
        composeFiles: composeFilesFor(configFile.config),
        enrollmentPreview: {
          installationId: configFile.config.installationId,
          expiresAt: record.expiresAt,
          tokenIssued: true,
        },
      };
      if (json) printJson(out);
      else {
        process.stderr.write(`BLOCKED: ${msg}\n`);
        process.stdout.write(
          `Expected URL after Docker starts: ${configFile.config.baseUrl}\n` +
            `First-owner enrollment uses an expiring single-use token (15m TTL); public signup is disabled.\n`,
        );
      }
      process.exitCode = 2;
      return;
    }

    const args = [
      "compose",
      "-p",
      configFile.config.installationId,
      ...composeFilesFor(configFile.config),
      "up",
      "-d",
      "--wait",
    ];
    if (dryRun) {
      printJson({ ok: true, dryRun: true, command: ["docker", ...args] });
      return;
    }
    const composeEnv = {
      ...process.env,
      ORBIT_INSTALLATION_ID: configFile.config.installationId,
      ORBIT_BASE_URL: configFile.config.baseUrl,
      ORBIT_PUBLIC_REGISTRATION_ENABLED: String(configFile.config.publicRegistrationEnabled),
      ORBIT_UNTRUSTED_EXECUTION_ENABLED: String(configFile.config.untrustedExecutionEnabled),
      ORBIT_PROXY_HTTP_PORT: String(configFile.config.ports.proxyHttp),
      ORBIT_WEB_PORT: String(configFile.config.ports.web),
      ORBIT_CACHE_BUDGET_BYTES: String(configFile.config.budgets.maxCacheBytes),
      ORBIT_WORKER_GRACE_PERIOD_MS: String(configFile.config.budgets.workerGracePeriodMs),
      POSTGRES_PASSWORD: configFile.secrets.postgresPassword,
      ORBIT_JWT_SECRET: configFile.secrets.jwtSecret,
    };
    const res = spawnSync("docker", args, { stdio: "inherit", env: composeEnv });
    if (res.status !== 0) {
      process.exitCode = res.status ?? 1;
      return;
    }
    process.stdout.write(
      `Orbit is ready at ${configFile.config.baseUrl}\n` +
        `Single-use operator enrollment token (expires ${record.expiresAt}): ${rawToken}\n`,
    );
    return;
  }

  if (command === "status") {
    const state = await readInstallationState(path.join(configFile.config.dataDir, "state"));
    const storage = await measureStorageByClass({
      dataDir: configFile.config.dataDir,
      cacheBudgetBytes: configFile.config.budgets.maxCacheBytes,
      lowDiskWarningBytes: configFile.config.budgets.lowDiskWarningBytes,
    });
    const dockerAvail = hasDocker();
    let services = [];
    if (dockerAvail) {
      const ps = spawnSync(
        "docker",
        ["compose", "-p", configFile.config.installationId, "ps", "--format", "json"],
        { encoding: "utf8" },
      );
      if (ps.status === 0 && ps.stdout.trim()) {
        try {
          services = ps.stdout
            .trim()
            .split(/\r?\n/)
            .map((line) => JSON.parse(line));
        } catch {
          services = [];
        }
      }
    }
    const out = {
      installationId: configFile.config.installationId,
      mode: configFile.config.mode,
      release: state?.release ?? SELF_HOST_RELEASE,
      schemaVersion: state?.schemaVersion ?? SELF_HOST_SCHEMA_VERSION,
      status: dockerAvail ? (state?.status ?? "READY") : "DOCKER_UNAVAILABLE",
      lastBackupId: state?.lastBackupId ?? null,
      lastVerifiedRestoreAt: state?.lastVerifiedRestoreAt ?? null,
      storage,
      services,
      ports: DEFAULT_PORT_INVENTORY,
      volumes: DEFAULT_VOLUME_INVENTORY,
    };
    if (json) printJson(out);
    else {
      process.stdout.write(
        `Orbit Self-Host Status — ${out.installationId}\n` +
          `  Mode / Release : ${out.mode} / v${out.release}\n` +
          `  Schema         : ${out.schemaVersion}\n` +
          `  Runtime        : ${out.status}\n` +
          `  Storage total  : ${storage.totalLogicalBytes} bytes (cache ${storage.cacheUsedBytes}/${storage.cacheBudgetBytes} bytes)\n` +
          `  Last backup    : ${out.lastBackupId ?? "none"}\n` +
          `  Last restore   : ${out.lastVerifiedRestoreAt ?? "never"}\n`,
      );
    }
    return;
  }

  if (command === "logs") {
    const service = flagStr(flags, "service", undefined);
    const tail = String(Math.min(500, Math.max(10, Number(flagStr(flags, "tail", "100")))));
    if (!hasDocker()) {
      const msg = "Docker daemon unavailable; no live container logs to display.";
      if (json) printJson({ ok: false, status: "BLOCKED", message: msg });
      else process.stderr.write(`BLOCKED: ${msg}\n`);
      process.exitCode = 2;
      return;
    }
    const args = ["compose", "-p", configFile.config.installationId, "logs", "--tail", tail];
    if (service) args.push(service);
    const res = spawnSync("docker", args, { encoding: "utf8" });
    process.stdout.write(redactSecrets(res.stdout ?? "", knownSecrets));
    process.stderr.write(redactSecrets(res.stderr ?? "", knownSecrets));
    process.exitCode = res.status ?? 0;
    return;
  }

  if (command === "backup") {
    const res = await createEncryptedBackup({
      config: configFile.config,
      dryRun,
    });
    if (json) printJson(res);
    else {
      process.stdout.write(
        `${dryRun ? "Dry-run backup plan" : "Verified encrypted backup created"}: ${res.backupId}\n` +
          `  Objects : ${res.manifest.objectCount} (${res.manifest.totalBytes} bytes)\n` +
          `  Archive : ${res.archivePath}\n` +
          `  Elapsed : ${res.elapsedMs} ms\n`,
      );
    }
    return;
  }

  if (command === "restore") {
    const archivePath = flagStr(flags, "backup", "");
    const dest = flagStr(flags, "dest", "");
    const keyFile = flagStr(flags, "key-file", configFile.config.backupKeyFile);
    if (!archivePath || !dest) {
      const msg = "restore requires explicit --backup <archive.orbit.enc> and --dest <empty-dir>.";
      if (json) printJson({ ok: false, error: "MISSING_ARGS", message: msg });
      else process.stderr.write(`ERROR: ${msg}\n`);
      process.exitCode = 1;
      return;
    }
    const res = await restoreEncryptedBackup({
      archivePath: path.resolve(archivePath),
      backupKeyFile: path.resolve(keyFile),
      targetInstallationId: flagStr(flags, "target-id", `${installationId}-restored`),
      targetConfigPath: path.resolve(dest, "config.json"),
      targetDataDir: path.resolve(dest, "data"),
      targetBackupDir: path.resolve(dest, "backups"),
      dryRun,
    });
    if (json) printJson(res);
    else {
      process.stdout.write(
        `${dryRun ? "Dry-run restore verified" : "Restore complete"}: ${res.restoredFiles} files (${res.restoredBytes} bytes) in ${res.restoreDurationMs} ms\n` +
          `  Safe mode: outbound mail, webhooks, scheduled jobs, and worker claims disabled until validated.\n`,
      );
    }
    return;
  }

  if (command === "upgrade") {
    const targetRelease = flagStr(flags, "target-version", SELF_HOST_RELEASE);
    const simulateFail = flagStr(flags, "simulate-migration-failure", undefined);
    const res = await runSafeUpgrade({
      config: configFile.config,
      targetRelease,
      targetSchemaVersion: SELF_HOST_SCHEMA_VERSION,
      migrationsToApply: [SELF_HOST_SCHEMA_VERSION],
      dryRun,
      simulateMigrationFailureAt: simulateFail,
    });
    if (json) printJson(res);
    else process.stdout.write(`${res.message}\n`);
    if (!res.ok) process.exitCode = 1;
    return;
  }

  if (command === "down") {
    if (!hasDocker()) {
      const msg = "Docker daemon unavailable; nothing running to stop. Persistent data retained.";
      if (json) printJson({ ok: true, status: "NOOP", message: msg });
      else process.stdout.write(`${msg}\n`);
      return;
    }
    const args = ["compose", "-p", configFile.config.installationId, "down"];
    if (dryRun) {
      printJson({ ok: true, dryRun: true, command: ["docker", ...args] });
      return;
    }
    // Never pass -v / --volumes: down strictly retains all persistent data.
    const res = spawnSync("docker", args, { stdio: "inherit" });
    process.exitCode = res.status ?? 0;
    return;
  }

  const msg = `Unknown command "${command}".`;
  if (json) printJson({ ok: false, error: "UNKNOWN_COMMAND", message: msg });
  else {
    process.stderr.write(`ERROR: ${msg}\n`);
    printHelp();
  }
  process.exitCode = 1;
}

main().catch((err) => {
  process.stderr.write(`FATAL: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exitCode = 1;
});
