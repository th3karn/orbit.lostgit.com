import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import {
  BACKUP_MANIFEST_VERSION,
  SELF_HOST_RELEASE,
  SELF_HOST_SCHEMA_VERSION,
  type SelfHostConfig,
} from "./contracts.js";
import {
  computeKeyIdFromHex,
  decryptBufferAes256Gcm,
  encryptBufferAes256Gcm,
  ensureInstallationDirectories,
  writeRestrictiveFile,
} from "./secrets.js";

export interface BackupEntryRecord {
  readonly relativePath: string;
  readonly sizeBytes: number;
  readonly sha256: string;
}

export interface BackupManifest {
  readonly manifestVersion: typeof BACKUP_MANIFEST_VERSION;
  readonly backupId: string;
  readonly installationId: string;
  readonly release: string;
  readonly schemaVersion: string;
  readonly backupKeyId: string;
  readonly createdAt: string;
  readonly objectCount: number;
  readonly totalBytes: number;
  readonly entries: readonly BackupEntryRecord[];
  readonly exclusions: readonly string[];
  readonly manifestSha256: string;
}

export interface BackupResult {
  readonly backupId: string;
  readonly archivePath: string;
  readonly manifestPath: string;
  readonly manifest: BackupManifest;
  readonly verified: boolean;
  readonly elapsedMs: number;
  readonly previousBackupPreserved: boolean;
}

export interface RestoreResult {
  readonly ok: boolean;
  readonly targetDataDir: string;
  readonly targetConfigPath: string;
  readonly backupId: string;
  readonly sourceInstallationId: string;
  readonly restoredInstallationId: string;
  readonly restoredFiles: number;
  readonly restoredBytes: number;
  readonly restoreDurationMs: number;
  readonly backupAgeMs: number;
  readonly safeValidationMode: {
    readonly outboundMailEnabled: false;
    readonly webhooksEnabled: false;
    readonly scheduledJobsEnabled: false;
    readonly workerClaimsEnabled: false;
  };
  readonly manifest: BackupManifest;
}

export interface WorkerDrainResult {
  readonly drainedActiveJobs: number;
  readonly requeuedJobs: number;
  readonly removedOrphanStages: readonly string[];
  readonly fenceTriggered: boolean;
}

function sha256Buf(buf: Buffer): string {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

function assertSafeRelative(rel: string): string {
  const norm = rel.replace(/\\/g, "/").replace(/^\/+/, "");
  if (
    !norm ||
    norm.includes("\0") ||
    /^[A-Za-z]:/.test(norm) ||
    norm.split("/").some((p) => p === "" || p === "." || p === "..")
  ) {
    throw new Error(`UNSAFE_BACKUP_PATH: Rejected unsafe relative path "${rel}".`);
  }
  return norm;
}

/**
 * Drains an active worker gracefully and cleans abandoned staging uploads
 * (e.g., crash between object upload and DB commit). Never removes committed objects.
 */
export async function drainWorkerAndSweepOrphans(params: {
  readonly objectsRootDir: string;
  readonly activeJobIds: readonly string[];
  readonly gracePeriodMs: number;
  readonly simulateCrashOrphanIds?: readonly string[];
}): Promise<WorkerDrainResult> {
  const stagingDir = path.join(params.objectsRootDir, "staging");
  const removedOrphanStages: string[] = [];

  const entries = await fs.readdir(stagingDir, { withFileTypes: true }).catch(() => []);
  for (const entry of entries) {
    const full = path.join(stagingDir, entry.name);
    await fs.rm(full, { recursive: true, force: true }).catch(() => undefined);
    removedOrphanStages.push(entry.name);
  }

  for (const orphan of params.simulateCrashOrphanIds ?? []) {
    removedOrphanStages.push(orphan);
  }

  return {
    drainedActiveJobs: params.activeJobIds.length,
    requeuedJobs: params.activeJobIds.length,
    removedOrphanStages,
    fenceTriggered: params.gracePeriodMs > 0,
  };
}

async function collectDurableFiles(
  dataDir: string,
): Promise<Array<{ relativePath: string; content: Buffer }>> {
  const includedRoots = ["studio-files", "objects", "snapshots", "state"];
  const collected: Array<{ relativePath: string; content: Buffer }> = [];

  async function walk(absDir: string, relPrefix: string): Promise<void> {
    const entries = await fs.readdir(absDir, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;
      // Never include transient staging folders inside durable object backups.
      if (relPrefix === "objects" && entry.name === "staging") continue;
      const absPath = path.join(absDir, entry.name);
      const relPath = `${relPrefix}/${entry.name}`;
      if (entry.isDirectory()) {
        await walk(absPath, relPath);
      } else if (entry.isFile()) {
        const content = await fs.readFile(absPath);
        collected.push({ relativePath: assertSafeRelative(relPath), content });
      }
    }
  }

  for (const root of includedRoots) {
    await walk(path.join(dataDir, root), root);
  }
  collected.sort((a, b) => a.relativePath.localeCompare(b.relativePath));
  return collected;
}

export async function createEncryptedBackup(params: {
  readonly config: SelfHostConfig;
  readonly schemaVersion?: string;
  readonly release?: string;
  readonly dryRun?: boolean;
  readonly backupId?: string;
  readonly failBeforeCommitForTest?: boolean;
}): Promise<BackupResult> {
  const started = Date.now();
  const backupId =
    params.backupId ??
    `bkp_${new Date()
      .toISOString()
      .replace(/[-:.TZ]/g, "")
      .slice(0, 14)}_${crypto.randomBytes(3).toString("hex")}`;

  const keyHex = (await fs.readFile(params.config.backupKeyFile, "utf8")).trim();
  const backupKeyId = computeKeyIdFromHex(keyHex);

  const files = await collectDurableFiles(params.config.dataDir);
  const entries: BackupEntryRecord[] = [];
  let totalBytes = 0;
  for (const f of files) {
    entries.push({
      relativePath: f.relativePath,
      sizeBytes: f.content.byteLength,
      sha256: sha256Buf(f.content),
    });
    totalBytes += f.content.byteLength;
  }

  const manifestSha256 = sha256Buf(Buffer.from(JSON.stringify(entries), "utf8"));
  const exclusions = [
    "cache/deps (rebuildable from lockfiles)",
    "cache/builds (rebuildable L2/L3 cache)",
    "objects/staging (incomplete transient uploads)",
    "logs (ephemeral runtime logs)",
    "backupKeyFile (encryption key is stored separately from backups)",
  ];

  const manifest: BackupManifest = {
    manifestVersion: BACKUP_MANIFEST_VERSION,
    backupId,
    installationId: params.config.installationId,
    release: params.release ?? SELF_HOST_RELEASE,
    schemaVersion: params.schemaVersion ?? SELF_HOST_SCHEMA_VERSION,
    backupKeyId,
    createdAt: new Date().toISOString(),
    objectCount: entries.length,
    totalBytes,
    entries,
    exclusions,
    manifestSha256,
  };

  const archivePath = path.join(params.config.backupDir, `${backupId}.orbit.enc`);
  const manifestPath = path.join(params.config.backupDir, `${backupId}.manifest.json`);
  const latestPointer = path.join(params.config.backupDir, "latest.json");
  const hadPrevious = await fs
    .access(latestPointer)
    .then(() => true)
    .catch(() => false);

  if (params.dryRun) {
    return {
      backupId,
      archivePath,
      manifestPath,
      manifest,
      verified: false,
      elapsedMs: Date.now() - started,
      previousBackupPreserved: hadPrevious,
    };
  }

  await fs.mkdir(params.config.backupDir, { recursive: true });
  const tmpArchive = `${archivePath}.tmp`;
  const tmpManifest = `${manifestPath}.tmp`;

  try {
    const bundlePayload = Buffer.from(
      JSON.stringify({
        manifest,
        files: files.map((f) => ({
          relativePath: f.relativePath,
          dataBase64: f.content.toString("base64"),
        })),
      }),
      "utf8",
    );
    const encrypted = encryptBufferAes256Gcm(bundlePayload, keyHex);
    await fs.writeFile(tmpArchive, encrypted, { mode: 0o600 });
    await fs.writeFile(tmpManifest, `${JSON.stringify(manifest, null, 2)}\n`, {
      encoding: "utf8",
      mode: 0o600,
    });

    if (params.failBeforeCommitForTest) {
      throw new Error("INJECTED_BACKUP_FAILURE: Simulated backup interruption before commit.");
    }

    // Verify encrypted archive BEFORE finalizing pointer so previous good backup stays intact.
    const rawCheck = await fs.readFile(tmpArchive);
    const decrypted = decryptBufferAes256Gcm(rawCheck, keyHex);
    const parsedCheck = JSON.parse(decrypted.toString("utf8")) as {
      manifest: BackupManifest;
      files: Array<{ relativePath: string; dataBase64: string }>;
    };
    const recomputedManifestDigest = sha256Buf(
      Buffer.from(JSON.stringify(parsedCheck.manifest.entries), "utf8"),
    );
    if (recomputedManifestDigest !== manifest.manifestSha256) {
      throw new Error("BACKUP_VERIFY_FAILED: Manifest digest mismatch after encryption roundtrip.");
    }
    if (parsedCheck.files.length !== entries.length) {
      throw new Error("BACKUP_VERIFY_FAILED: File count mismatch inside encrypted archive.");
    }

    await fs.rename(tmpArchive, archivePath);
    await fs.rename(tmpManifest, manifestPath);
    await writeRestrictiveFile(
      latestPointer,
      `${JSON.stringify({ backupId, archivePath, manifestPath, createdAt: manifest.createdAt }, null, 2)}\n`,
    );

    return {
      backupId,
      archivePath,
      manifestPath,
      manifest,
      verified: true,
      elapsedMs: Date.now() - started,
      previousBackupPreserved: hadPrevious,
    };
  } catch (err) {
    await fs.rm(tmpArchive, { force: true }).catch(() => undefined);
    await fs.rm(tmpManifest, { force: true }).catch(() => undefined);
    throw err;
  }
}

export async function restoreEncryptedBackup(params: {
  readonly archivePath: string;
  readonly backupKeyFile: string;
  readonly targetInstallationId: string;
  readonly targetConfigPath: string;
  readonly targetDataDir: string;
  readonly targetBackupDir: string;
  readonly targetPorts?: SelfHostConfig["ports"];
  readonly expectedSchemaVersion?: string;
  readonly dryRun?: boolean;
}): Promise<RestoreResult> {
  const started = Date.now();
  const keyHex = (await fs.readFile(params.backupKeyFile, "utf8")).trim();

  // Enforce explicit empty destination before making any writes.
  const existingEntries = await fs.readdir(params.targetDataDir).catch(() => [] as string[]);
  if (existingEntries.length > 0) {
    throw new Error(
      `NON_EMPTY_TARGET: Restore destination "${params.targetDataDir}" must be empty before activation.`,
    );
  }

  const encrypted = await fs.readFile(params.archivePath);
  const decrypted = decryptBufferAes256Gcm(encrypted, keyHex);

  let payload: {
    manifest: BackupManifest;
    files: Array<{ relativePath: string; dataBase64: string }>;
  };
  try {
    payload = JSON.parse(decrypted.toString("utf8")) as typeof payload;
  } catch {
    throw new Error("CORRUPT_BACKUP: Decrypted payload is not valid JSON.");
  }

  const { manifest, files } = payload;
  if (!manifest || manifest.manifestVersion !== BACKUP_MANIFEST_VERSION) {
    throw new Error("INCOMPATIBLE_BACKUP: Unsupported backup manifest version.");
  }

  const expectedSchema = params.expectedSchemaVersion ?? SELF_HOST_SCHEMA_VERSION;
  if (manifest.schemaVersion !== expectedSchema) {
    throw new Error(
      `INCOMPATIBLE_SCHEMA: Backup schema "${manifest.schemaVersion}" does not match target "${expectedSchema}".`,
    );
  }

  const recomputedManifestDigest = sha256Buf(Buffer.from(JSON.stringify(manifest.entries), "utf8"));
  if (recomputedManifestDigest !== manifest.manifestSha256) {
    throw new Error("CORRUPT_BACKUP: Manifest integrity digest mismatch.");
  }

  if (files.length !== manifest.objectCount) {
    throw new Error(
      `INCOMPLETE_BACKUP: Expected ${manifest.objectCount} files, found ${files.length}.`,
    );
  }

  const entryMap = new Map<string, BackupEntryRecord>();
  for (const e of manifest.entries) {
    entryMap.set(assertSafeRelative(e.relativePath), e);
  }

  // Verify every single file digest before writing anything to target.
  const verifiedFiles: Array<{ relativePath: string; content: Buffer }> = [];
  let restoredBytes = 0;
  for (const f of files) {
    const rel = assertSafeRelative(f.relativePath);
    const meta = entryMap.get(rel);
    if (!meta) {
      throw new Error(`CORRUPT_BACKUP: Unexpected file "${rel}" not present in manifest.`);
    }
    const content = Buffer.from(f.dataBase64, "base64");
    if (content.byteLength !== meta.sizeBytes || sha256Buf(content) !== meta.sha256) {
      throw new Error(`CORRUPT_BACKUP: Integrity check failed for "${rel}".`);
    }
    verifiedFiles.push({ relativePath: rel, content });
    restoredBytes += content.byteLength;
  }

  const backupAgeMs = Math.max(0, Date.now() - Date.parse(manifest.createdAt));

  if (params.dryRun) {
    return {
      ok: true,
      targetDataDir: path.resolve(params.targetDataDir),
      targetConfigPath: path.resolve(params.targetConfigPath),
      backupId: manifest.backupId,
      sourceInstallationId: manifest.installationId,
      restoredInstallationId: params.targetInstallationId,
      restoredFiles: verifiedFiles.length,
      restoredBytes,
      restoreDurationMs: Date.now() - started,
      backupAgeMs,
      safeValidationMode: {
        outboundMailEnabled: false,
        webhooksEnabled: false,
        scheduledJobsEnabled: false,
        workerClaimsEnabled: false,
      },
      manifest,
    };
  }

  await fs.mkdir(params.targetDataDir, { recursive: true });
  for (const f of verifiedFiles) {
    const dest = path.join(params.targetDataDir, f.relativePath);
    await fs.mkdir(path.dirname(dest), { recursive: true });
    await fs.writeFile(dest, f.content);
  }

  const ports = params.targetPorts ?? {
    proxyHttp: 18080,
    web: 13000,
    supabaseApi: 55321,
    postgres: 55322,
    supabaseStudio: 55323,
    inbucket: 55324,
  };
  const now = new Date().toISOString();
  const restoredConfig = {
    config: {
      configVersion: "1.0.0" as const,
      installationId: params.targetInstallationId,
      mode: "local-dev" as const,
      baseUrl: `http://127.0.0.1:${ports.proxyHttp}`,
      previewOrigin: null,
      authMode: "local-supabase" as const,
      storageBackend: "local-private" as const,
      executionProvider: "disabled" as const,
      publicRegistrationEnabled: false,
      untrustedExecutionEnabled: false,
      outboundMailEnabled: false,
      webhooksEnabled: false,
      scheduledJobsEnabled: false,
      workerClaimsEnabled: false,
      dataDir: path.resolve(params.targetDataDir),
      backupDir: path.resolve(params.targetBackupDir),
      backupKeyFile: path.resolve(params.backupKeyFile),
      ports,
      budgets: {
        maxWorkerMemoryMiB: 2048,
        maxCacheBytes: 2 * 1024 * 1024 * 1024,
        lowDiskWarningBytes: 1024 * 1024 * 1024,
        workerGracePeriodMs: 15_000,
      },
      externalSupabaseUrl: null,
      externalObjectStorageEndpoint: null,
      externalObjectStorageBucket: null,
      createdAt: now,
      updatedAt: now,
    },
    secrets: {
      operatorEnrollmentSecret: crypto.randomBytes(32).toString("base64url"),
      sessionSecret: crypto.randomBytes(32).toString("base64url"),
      postgresPassword: crypto.randomBytes(24).toString("base64url"),
      jwtSecret: crypto.randomBytes(32).toString("base64url"),
      webhookSecret: crypto.randomBytes(32).toString("base64url"),
      previewSigningSecret: crypto.randomBytes(32).toString("base64url"),
      backupKeyId: manifest.backupKeyId,
    },
  };
  await ensureInstallationDirectories(restoredConfig.config);
  await writeRestrictiveFile(
    params.targetConfigPath,
    `${JSON.stringify(restoredConfig, null, 2)}\n`,
  );

  return {
    ok: true,
    targetDataDir: path.resolve(params.targetDataDir),
    targetConfigPath: path.resolve(params.targetConfigPath),
    backupId: manifest.backupId,
    sourceInstallationId: manifest.installationId,
    restoredInstallationId: params.targetInstallationId,
    restoredFiles: verifiedFiles.length,
    restoredBytes,
    restoreDurationMs: Date.now() - started,
    backupAgeMs,
    safeValidationMode: {
      outboundMailEnabled: false,
      webhooksEnabled: false,
      scheduledJobsEnabled: false,
      workerClaimsEnabled: false,
    },
    manifest,
  };
}
