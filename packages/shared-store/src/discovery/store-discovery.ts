import crypto from "node:crypto";
import type { Dirent } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import {
  buildSanitizedSubprocessEnv,
  probeBackendVersion,
  resolveTrustedBackendExecutable,
  runTrustedBackendCommand,
} from "@orbit/dependencies";
import { readFilesystemIdentity } from "@orbit/storage";
import type { PackageStore, StoreUsage } from "@orbit/types";
import { detectVolumeCapabilities } from "../capabilities/filesystem.js";

async function existsDir(dirPath: string): Promise<boolean> {
  try {
    const st = await fs.lstat(dirPath);
    return st.isDirectory() && !st.isSymbolicLink();
  } catch {
    return false;
  }
}

async function measureStoreLogicalUsage(
  storePath: string,
  maxFiles = 50_000,
): Promise<StoreUsage | null> {
  if (!(await existsDir(storePath))) return null;

  let logicalBytes = 0n;
  let uniqueBytes = 0n;
  let fileCount = 0;
  let hardLinkedIdentityCount = 0;
  const seenIdentities = new Set<string>();
  const limitations: string[] = [];
  const stack: string[] = [storePath];
  let truncated = false;

  while (stack.length > 0) {
    const dir = stack.pop();
    if (!dir) continue;
    let entries: Dirent[];
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      limitations.push(`Unreadable store subdirectory skipped: ${path.basename(dir)}`);
      continue;
    }

    for (const entry of entries) {
      if (fileCount >= maxFiles) {
        truncated = true;
        break;
      }
      const full = path.join(dir, entry.name);
      let st;
      try {
        st = await fs.lstat(full);
      } catch {
        continue;
      }
      if (st.isSymbolicLink()) continue;
      if (st.isDirectory()) {
        stack.push(full);
        continue;
      }
      if (st.isFile()) {
        fileCount += 1;
        const sz = BigInt(st.size);
        logicalBytes += sz;
        const idKey = `${String(st.dev)}:${String(st.ino)}`;
        if (!seenIdentities.has(idKey)) {
          seenIdentities.add(idKey);
          uniqueBytes += sz;
          if (st.nlink > 1) {
            hardLinkedIdentityCount += 1;
          }
        }
      }
    }
    if (truncated) break;
  }

  if (truncated) {
    limitations.push(`Store usage scan capped at ${maxFiles} files for bounded performance.`);
  }
  limitations.push(
    "Physical block allocation is unavailable via Node.js stat on Windows; store logical size is reported without assigning the whole store to any individual project.",
  );

  return {
    logicalBytes: logicalBytes.toString(10),
    uniqueIdentityBytes: uniqueBytes.toString(10),
    allocatedBytes: null,
    fileCount,
    uniqueIdentityCount: seenIdentities.size,
    hardLinkedIdentityCount,
    limitations,
  };
}

export interface DiscoverStoreOptions {
  cwd: string;
  explicitStoreDir?: string | undefined;
  runStoreStatus?: boolean | undefined;
  measureUsage?: boolean | undefined;
  probeBaseDir?: string | undefined;
  allowMutationProbe?: boolean | undefined;
  maxStoreFiles?: number | undefined;
}

export interface DiscoverStoreDetailedResult {
  readonly store: PackageStore | null;
  readonly executablePath: string | null;
  readonly invocationKind: string;
  readonly versionExitCode: number | null;
  readonly storePathExitCode: number | null;
  readonly stderr: string;
  readonly failureReason: string | null;
}

/**
 * Detailed variant of `discoverPnpmStore` returning structured diagnostics
 * (subprocess exit codes, sanitized stderr, resolved executable, and failure reason).
 */
export async function discoverPnpmStoreDetailed(
  options: DiscoverStoreOptions,
): Promise<DiscoverStoreDetailedResult> {
  const versionInfo = await probeBackendVersion("pnpm", options.cwd);
  const resolved = await resolveTrustedBackendExecutable("pnpm");
  if (!resolved || !versionInfo.available) {
    return {
      store: null,
      executablePath: resolved?.executable ?? versionInfo.executablePath,
      invocationKind: resolved?.invocationKind ?? versionInfo.invocationKind,
      versionExitCode: versionInfo.available ? 0 : null,
      storePathExitCode: null,
      stderr: versionInfo.error ?? "",
      failureReason: !resolved
        ? "Trusted global pnpm executable not found (project-local node_modules/.bin is blocked)."
        : `pnpm --version failed: ${versionInfo.error ?? "unknown error"}`,
    };
  }

  const env = buildSanitizedSubprocessEnv({
    backend: "pnpm",
    storeDir: options.explicitStoreDir,
    disableScripts: true,
  });

  const pathArgs = options.explicitStoreDir
    ? ["store", "path", "--store-dir", options.explicitStoreDir]
    : ["store", "path"];

  const pathRes = await runTrustedBackendCommand({
    resolved,
    args: pathArgs,
    cwd: options.cwd,
    env,
    timeoutMs: 15_000,
  });

  const stdoutLines = pathRes.stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith("WARN") && !line.startsWith("!"));

  const discoveredRaw =
    pathRes.exitCode === 0
      ? (stdoutLines.at(-1) ?? options.explicitStoreDir ?? "")
      : (options.explicitStoreDir ?? "");

  if (!discoveredRaw) {
    return {
      store: null,
      executablePath: resolved.executable,
      invocationKind: resolved.invocationKind,
      versionExitCode: 0,
      storePathExitCode: pathRes.exitCode,
      stderr: pathRes.stderr.trim().slice(0, 500),
      failureReason: `pnpm store path exited with code ${pathRes.exitCode} and returned no path.`,
    };
  }

  const storePath = path.resolve(discoveredRaw);
  const exists = await existsDir(storePath);
  const canonicalPath = exists ? await fs.realpath(storePath).catch(() => storePath) : storePath;
  const storeStat = await readFilesystemIdentity(exists ? canonicalPath : path.dirname(storePath));
  const volume = await detectVolumeCapabilities({
    targetPath: exists ? canonicalPath : path.dirname(storePath),
    probeBaseDir: options.probeBaseDir,
    allowMutationProbe: options.allowMutationProbe ?? false,
  });

  const diagnostics: string[] = [];
  if (pathRes.exitCode !== 0) {
    diagnostics.push(
      `pnpm store path exited with code ${pathRes.exitCode}: ${(pathRes.stderr || pathRes.stdout).trim().slice(0, 300)}`,
    );
  }
  let readable = false;
  let writable = false;
  let storeStatusExitCode: number | null = null;

  if (exists) {
    try {
      await fs.access(canonicalPath, 4 /* R_OK */);
      readable = true;
    } catch {
      diagnostics.push("Store directory is not readable by current user.");
    }
    try {
      await fs.access(canonicalPath, 2 /* W_OK */);
      writable = true;
    } catch {
      diagnostics.push(
        "Store directory is read-only; new installs may require --frozen-store or another store.",
      );
    }

    if (options.runStoreStatus) {
      const statusArgs = options.explicitStoreDir
        ? ["store", "status", "--store-dir", options.explicitStoreDir]
        : ["store", "status"];
      const stRes = await runTrustedBackendCommand({
        resolved,
        args: statusArgs,
        cwd: options.cwd,
        env,
        timeoutMs: 30_000,
      });
      storeStatusExitCode = stRes.exitCode;
      if (stRes.exitCode !== 0) {
        diagnostics.push(
          `pnpm store status reported non-zero exit (${stRes.exitCode}): ${(stRes.stderr || stRes.stdout).trim().slice(0, 300)}`,
        );
      } else {
        diagnostics.push("pnpm store status passed (checks modified unpacked packages only).");
      }
    }
  } else {
    diagnostics.push(
      "Store directory does not exist yet; pnpm will initialize it upon first install.",
    );
  }

  const usage =
    options.measureUsage && exists
      ? await measureStoreLogicalUsage(canonicalPath, options.maxStoreFiles)
      : null;

  const healthStatus: PackageStore["health"]["status"] = !exists
    ? "missing"
    : !readable
      ? "degraded"
      : storeStatusExitCode !== null && storeStatusExitCode !== 0
        ? "warnings"
        : !writable
          ? "warnings"
          : "healthy";

  const storeId = `store_${crypto.createHash("sha256").update(`pnpm:${canonicalPath.toLowerCase()}`).digest("hex").slice(0, 14)}`;

  return {
    store: {
      identity: {
        storeId,
        backend: "pnpm",
        storePath,
        canonicalPath,
        volumeId: storeStat.volumeId,
      },
      exists,
      packageManagerVersion: versionInfo.version,
      volume,
      health: {
        status: healthStatus,
        readable,
        writable,
        storeStatusExitCode,
        diagnostics,
      },
      usage,
      associatedProjectIds: [],
      crossVolumeProjectPaths: [],
      discoveredAt: new Date().toISOString(),
    },
    executablePath: resolved.executable,
    invocationKind: resolved.invocationKind,
    versionExitCode: 0,
    storePathExitCode: pathRes.exitCode,
    stderr: pathRes.stderr.trim().slice(0, 500),
    failureReason: null,
  };
}

/**
 * Discovers the active pnpm content-addressable store path via `pnpm store path`
 * (or explicit `explicitStoreDir`) without modifying global pnpm configuration or
 * assuming internal pnpm directory layouts.
 */
export async function discoverPnpmStore(
  options: DiscoverStoreOptions,
): Promise<PackageStore | null> {
  const result = await discoverPnpmStoreDetailed(options);
  return result.store;
}
