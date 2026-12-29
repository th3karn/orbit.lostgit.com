import { execFileSync } from "node:child_process";
import fs from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import type { StoredSelfHostConfigFile } from "./contracts.js";

export type DoctorStatus = "PASS" | "WARN" | "BLOCKED" | "FAIL";

export interface DoctorCheckItem {
  readonly id: string;
  readonly status: DoctorStatus;
  readonly blocking: boolean;
  readonly summary: string;
  readonly remedy: string | null;
}

export interface DoctorReport {
  readonly installationId: string;
  readonly checkedAt: string;
  readonly platform: string;
  readonly cpus: number;
  readonly memoryGiB: number;
  readonly pathContainsSpaces: boolean;
  readonly checks: readonly DoctorCheckItem[];
  readonly blockingFailures: number;
  readonly warnings: number;
  readonly ok: boolean;
}

function commandExists(cmd: string): boolean {
  try {
    const checker = process.platform === "win32" ? "where" : "which";
    execFileSync(checker, [cmd], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

export async function isPortAvailable(port: number, host = "127.0.0.1"): Promise<boolean> {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.once("error", () => resolve(false));
    srv.once("listening", () => {
      srv.close(() => resolve(true));
    });
    srv.listen(port, host);
  });
}

export async function runSelfHostDoctor(params: {
  readonly configFile: StoredSelfHostConfigFile;
  readonly checkPorts?: boolean;
  readonly requireDocker?: boolean;
  readonly freeDiskBytesOverride?: number | null;
}): Promise<DoctorReport> {
  const { config, secrets } = params.configFile;
  const checks: DoctorCheckItem[] = [];
  const pathHasSpaces = config.dataDir.includes(" ");

  checks.push({
    id: "runtime.node",
    status: "PASS",
    blocking: false,
    summary: `Node.js ${process.version} available.`,
    remedy: null,
  });

  const dockerOk = commandExists("docker");
  checks.push({
    id: "runtime.docker",
    status: dockerOk ? "PASS" : params.requireDocker ? "FAIL" : "BLOCKED",
    blocking: Boolean(params.requireDocker && !dockerOk),
    summary: dockerOk
      ? "Docker CLI detected on host."
      : "Docker CLI is not installed on this host.",
    remedy: dockerOk
      ? null
      : "Install Docker Desktop (WSL2 on Windows) or Docker Engine on Linux to start container stacks.",
  });

  const supabaseOk = commandExists("supabase");
  checks.push({
    id: "runtime.supabase",
    status: supabaseOk ? "PASS" : config.authMode === "external-supabase" ? "PASS" : "WARN",
    blocking: false,
    summary:
      config.authMode === "external-supabase"
        ? "External Supabase mode selected; local Supabase CLI not required."
        : supabaseOk
          ? "Supabase CLI detected."
          : "Supabase CLI not found (Docker Compose stack provides PostgreSQL/Auth/Storage/Realtime).",
    remedy: supabaseOk ? null : "Optional: install Supabase CLI for local migration tooling.",
  });

  const caddyOk = commandExists("caddy");
  checks.push({
    id: "runtime.proxy",
    status: caddyOk ? "PASS" : "WARN",
    blocking: false,
    summary: caddyOk
      ? "Caddy CLI detected for reverse proxy validation."
      : "Host Caddy CLI absent (containerized Caddy image handles runtime routing).",
    remedy: null,
  });

  // URL consistency & security boundaries
  let urlOk = true;
  let urlMsg = `Base URL ${config.baseUrl} is valid.`;
  try {
    const parsedBase = new URL(config.baseUrl);
    if (config.mode === "single-server" && parsedBase.protocol !== "https:") {
      urlOk = false;
      urlMsg = "single-server mode should use HTTPS for baseUrl.";
    }
    if (config.previewOrigin) {
      const parsedPreview = new URL(config.previewOrigin);
      if (parsedPreview.hostname === parsedBase.hostname) {
        urlOk = false;
        urlMsg = "previewOrigin must use a separate domain from baseUrl to isolate cookies.";
      }
    }
  } catch {
    urlOk = false;
    urlMsg = "baseUrl or previewOrigin is malformed.";
  }
  checks.push({
    id: "config.urls",
    status: urlOk ? "PASS" : "FAIL",
    blocking: !urlOk,
    summary: urlMsg,
    remedy: urlOk
      ? null
      : "Use HTTPS in single-server mode and place previewOrigin on a distinct registrable domain.",
  });

  // Secrets presence check (never emits values!)
  const missingSecrets: string[] = [];
  if (secrets.operatorEnrollmentSecret.length < 32) missingSecrets.push("operatorEnrollmentSecret");
  if (secrets.sessionSecret.length < 32) missingSecrets.push("sessionSecret");
  if (secrets.postgresPassword.length < 24) missingSecrets.push("postgresPassword");
  if (secrets.jwtSecret.length < 32) missingSecrets.push("jwtSecret");
  if (secrets.webhookSecret.length < 32) missingSecrets.push("webhookSecret");
  if (secrets.previewSigningSecret.length < 32) missingSecrets.push("previewSigningSecret");

  const keyPresent = await fs
    .access(config.backupKeyFile)
    .then(() => true)
    .catch(() => false);
  if (!keyPresent) missingSecrets.push("backupKeyFile");

  checks.push({
    id: "config.secrets",
    status: missingSecrets.length === 0 ? "PASS" : "FAIL",
    blocking: missingSecrets.length > 0,
    summary:
      missingSecrets.length === 0
        ? `All required secrets and backup key (${secrets.backupKeyId}) are present.`
        : `Missing or weak secret(s): ${missingSecrets.join(", ")}.`,
    remedy:
      missingSecrets.length === 0
        ? null
        : "Run pnpm selfhost:init or restore your external backup key file.",
  });

  // Data dir writable & space check
  let writable = false;
  try {
    await fs.mkdir(config.dataDir, { recursive: true });
    const probe = path.join(config.dataDir, `.doctor-probe-${Date.now()}`);
    await fs.writeFile(probe, "ok", "utf8");
    await fs.rm(probe, { force: true });
    writable = true;
  } catch {
    writable = false;
  }
  checks.push({
    id: "storage.writable",
    status: writable ? "PASS" : "FAIL",
    blocking: !writable,
    summary: writable
      ? `Data directory is writable${pathHasSpaces ? " (spaces in path handled via argument arrays)" : ""}.`
      : "Data directory is not writable.",
    remedy: writable ? null : "Check filesystem permissions for the configured dataDir.",
  });

  let freeBytes: number | null = null;
  if (params.freeDiskBytesOverride !== undefined) {
    freeBytes = params.freeDiskBytesOverride;
  } else {
    try {
      const sfs = await fs.statfs(config.dataDir);
      freeBytes = Number(sfs.bavail) * Number(sfs.bsize);
    } catch {
      freeBytes = null;
    }
  }
  const diskLow = freeBytes !== null && freeBytes <= config.budgets.lowDiskWarningBytes;
  checks.push({
    id: "storage.disk",
    status: freeBytes === null ? "WARN" : diskLow ? "WARN" : "PASS",
    blocking: false,
    summary:
      freeBytes === null
        ? "Free disk space unavailable."
        : `${(freeBytes / (1024 * 1024 * 1024)).toFixed(2)} GiB free (warning threshold ${(config.budgets.lowDiskWarningBytes / (1024 * 1024 * 1024)).toFixed(2)} GiB).`,
    remedy: diskLow ? "Free disk space or reduce cache budgets before running builds." : null,
  });

  // Optional external providers
  if (config.storageBackend === "s3-r2" && !config.externalObjectStorageEndpoint) {
    checks.push({
      id: "provider.storage",
      status: "FAIL",
      blocking: true,
      summary: "s3-r2 storageBackend selected without externalObjectStorageEndpoint.",
      remedy: "Set ORBIT_OBJECT_STORAGE_* credentials or switch storageBackend to local-private.",
    });
  } else {
    checks.push({
      id: "provider.storage",
      status: "PASS",
      blocking: false,
      summary: `Storage backend configured: ${config.storageBackend}.`,
      remedy: null,
    });
  }

  // Execution isolation safety check
  checks.push({
    id: "provider.execution",
    status: config.executionProvider === "disabled" ? "PASS" : dockerOk ? "PASS" : "WARN",
    blocking: false,
    summary:
      config.executionProvider === "disabled"
        ? "Untrusted workload execution is disabled by default (safe baseline)."
        : `Execution provider: ${config.executionProvider}.`,
    remedy:
      config.executionProvider !== "disabled" && !dockerOk
        ? "Keep untrustedExecutionEnabled=false until isolated runtime host is available."
        : null,
  });

  // Port checks
  if (params.checkPorts !== false) {
    const portPairs: Array<[string, number]> = [
      ["proxyHttp", config.ports.proxyHttp],
      ["web", config.ports.web],
      ["supabaseApi", config.ports.supabaseApi],
      ["postgres", config.ports.postgres],
    ];
    for (const [name, port] of portPairs) {
      const avail = await isPortAvailable(port);
      checks.push({
        id: `port.${name}`,
        status: avail ? "PASS" : "FAIL",
        blocking: !avail,
        summary: avail
          ? `Loopback port ${port} (${name}) is available.`
          : `Port conflict detected on 127.0.0.1:${port} (${name}).`,
        remedy: avail ? null : `Stop the conflicting process or reconfigure ports.${name}.`,
      });
    }
  }

  const blockingFailures = checks.filter(
    (c) => c.blocking && (c.status === "FAIL" || c.status === "BLOCKED"),
  ).length;
  const warnings = checks.filter(
    (c) => c.status === "WARN" || (!c.blocking && c.status === "BLOCKED"),
  ).length;

  return {
    installationId: config.installationId,
    checkedAt: new Date().toISOString(),
    platform: `${process.platform}-${process.arch} (${os.release()})`,
    cpus: os.cpus().length,
    memoryGiB: Number((os.totalmem() / (1024 * 1024 * 1024)).toFixed(2)),
    pathContainsSpaces: pathHasSpaces,
    checks,
    blockingFailures,
    warnings,
    ok: blockingFailures === 0,
  };
}
