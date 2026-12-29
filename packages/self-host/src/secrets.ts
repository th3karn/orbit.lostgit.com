import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import {
  SELF_HOST_CONFIG_VERSION,
  SelfHostConfigSchema,
  SelfHostSecretsSchema,
  type AuthMode,
  type ExecutionProvider,
  type SelfHostConfig,
  type SelfHostMode,
  type SelfHostSecrets,
  type StorageBackend,
  type StoredSelfHostConfigFile,
} from "./contracts.js";

const ENVELOPE_MAGIC = "ORBITENC1";

export function generateSecret(bytes = 32): string {
  return crypto.randomBytes(bytes).toString("base64url");
}

export function generateBackupKeyHex(): { readonly keyHex: string; readonly keyId: string } {
  const key = crypto.randomBytes(32);
  const keyHex = key.toString("hex");
  const keyId = `bk_${crypto.createHash("sha256").update(key).digest("hex").slice(0, 12)}`;
  return { keyHex, keyId };
}

export function computeKeyIdFromHex(keyHex: string): string {
  const key = Buffer.from(keyHex.trim(), "hex");
  if (key.byteLength !== 32) {
    throw new Error("Backup encryption key must be 32 bytes (64 hex characters).");
  }
  return `bk_${crypto.createHash("sha256").update(key).digest("hex").slice(0, 12)}`;
}

/**
 * Encrypts binary payload with AES-256-GCM.
 * Envelope format: ORBITENC1 | keyIdLen(1) | keyId | nonce(12) | authTag(16) | ciphertext.
 */
export function encryptBufferAes256Gcm(plaintext: Buffer, keyHex: string): Buffer {
  const key = Buffer.from(keyHex.trim(), "hex");
  if (key.byteLength !== 32) {
    throw new Error("Encryption key must be 32 bytes (64 hex characters).");
  }
  const keyId = computeKeyIdFromHex(keyHex);
  const keyIdBuf = Buffer.from(keyId, "utf8");
  const nonce = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, nonce);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([
    Buffer.from(ENVELOPE_MAGIC, "ascii"),
    Buffer.from([keyIdBuf.byteLength]),
    keyIdBuf,
    nonce,
    authTag,
    ciphertext,
  ]);
}

export function decryptBufferAes256Gcm(envelope: Buffer, keyHex: string): Buffer {
  const key = Buffer.from(keyHex.trim(), "hex");
  if (key.byteLength !== 32) {
    throw new Error("Decryption key must be 32 bytes (64 hex characters).");
  }
  const magicLen = ENVELOPE_MAGIC.length;
  if (envelope.byteLength < magicLen + 1 + 12 + 16) {
    throw new Error("CORRUPT_BACKUP: Encrypted envelope is truncated.");
  }
  const magic = envelope.subarray(0, magicLen).toString("ascii");
  if (magic !== ENVELOPE_MAGIC) {
    throw new Error("CORRUPT_BACKUP: Unrecognized backup encryption envelope header.");
  }
  const keyIdLen = envelope.readUInt8(magicLen);
  const keyIdStart = magicLen + 1;
  const nonceStart = keyIdStart + keyIdLen;
  const tagStart = nonceStart + 12;
  const dataStart = tagStart + 16;
  if (envelope.byteLength < dataStart) {
    throw new Error("CORRUPT_BACKUP: Envelope header length exceeds file size.");
  }
  const envelopeKeyId = envelope.subarray(keyIdStart, nonceStart).toString("utf8");
  const providedKeyId = computeKeyIdFromHex(keyHex);
  if (envelopeKeyId !== providedKeyId) {
    throw new Error(
      `KEY_MISMATCH: Backup was encrypted with key ${envelopeKeyId}, but provided key is ${providedKeyId}.`,
    );
  }
  const nonce = envelope.subarray(nonceStart, tagStart);
  const authTag = envelope.subarray(tagStart, dataStart);
  const ciphertext = envelope.subarray(dataStart);
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, nonce);
  decipher.setAuthTag(authTag);
  try {
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  } catch {
    throw new Error(
      "CORRUPT_BACKUP: Authenticated decryption failed (data tampered or wrong key).",
    );
  }
}

export async function writeRestrictiveFile(filePath: string, content: string): Promise<void> {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.${crypto.randomUUID()}.tmp`;
  await fs.writeFile(tmpPath, content, { encoding: "utf8", mode: 0o600 });
  await fs.rename(tmpPath, filePath);
  // Best-effort chmod for POSIX (no-op / safe on Windows).
  await fs.chmod(filePath, 0o600).catch(() => undefined);
}

export interface InitInstallationOptions {
  readonly installationId: string;
  readonly configPath: string;
  readonly dataDir: string;
  readonly backupDir: string;
  readonly backupKeyFile: string;
  readonly mode?: SelfHostMode;
  readonly baseUrl?: string;
  readonly previewOrigin?: string | null;
  readonly authMode?: AuthMode;
  readonly storageBackend?: StorageBackend;
  readonly executionProvider?: ExecutionProvider;
  readonly proxyHttpPort?: number;
  readonly webPort?: number;
  readonly supabaseApiPort?: number;
  readonly postgresPort?: number;
  readonly externalSupabaseUrl?: string | null;
  readonly externalObjectStorageEndpoint?: string | null;
  readonly externalObjectStorageBucket?: string | null;
  readonly maxWorkerMemoryMiB?: number;
  readonly maxCacheBytes?: number;
  readonly lowDiskWarningBytes?: number;
}

export async function loadSelfHostConfig(configPath: string): Promise<StoredSelfHostConfigFile> {
  const raw = await fs.readFile(configPath, "utf8");
  const parsed = JSON.parse(raw) as { config?: unknown; secrets?: unknown };
  const config = SelfHostConfigSchema.parse(parsed.config);
  const secrets = SelfHostSecretsSchema.parse(parsed.secrets);
  return { config, secrets };
}

/**
 * Idempotent installation initializer.
 * Re-running init preserves existing cryptographic keys, installationId, and data directories.
 */
export async function initializeSelfHostConfig(opts: InitInstallationOptions): Promise<{
  readonly file: StoredSelfHostConfigFile;
  readonly created: boolean;
  readonly keyCreated: boolean;
}> {
  const resolvedConfigPath = path.resolve(opts.configPath);
  const existing = await loadSelfHostConfig(resolvedConfigPath).catch(() => null);
  if (existing) {
    // Ensure directories exist without overwriting keys or data.
    await ensureInstallationDirectories(existing.config);
    return { file: existing, created: false, keyCreated: false };
  }

  const mode = opts.mode ?? "local-dev";
  const resolvedKeyFile = path.resolve(opts.backupKeyFile);
  let keyCreated = false;
  let keyHex = await fs.readFile(resolvedKeyFile, "utf8").catch(() => null);
  let backupKeyId: string;

  if (keyHex && /^[0-9a-f]{64}$/i.test(keyHex.trim())) {
    backupKeyId = computeKeyIdFromHex(keyHex);
  } else {
    const generated = generateBackupKeyHex();
    keyHex = generated.keyHex;
    backupKeyId = generated.keyId;
    await writeRestrictiveFile(resolvedKeyFile, `${keyHex}\n`);
    keyCreated = true;
  }

  const now = new Date().toISOString();
  const baseUrl =
    opts.baseUrl ??
    (mode === "local-dev"
      ? `http://127.0.0.1:${opts.proxyHttpPort ?? 8080}`
      : "https://orbit.example.com");

  const config: SelfHostConfig = SelfHostConfigSchema.parse({
    configVersion: SELF_HOST_CONFIG_VERSION,
    installationId: opts.installationId,
    mode,
    baseUrl,
    previewOrigin: opts.previewOrigin ?? null,
    authMode: opts.authMode ?? "local-supabase",
    storageBackend: opts.storageBackend ?? "local-private",
    executionProvider: opts.executionProvider ?? "disabled",
    publicRegistrationEnabled: false,
    untrustedExecutionEnabled: false,
    outboundMailEnabled: mode === "single-server" ? false : false,
    webhooksEnabled: false,
    scheduledJobsEnabled: false,
    workerClaimsEnabled: false,
    dataDir: path.resolve(opts.dataDir),
    backupDir: path.resolve(opts.backupDir),
    backupKeyFile: resolvedKeyFile,
    ports: {
      proxyHttp: opts.proxyHttpPort ?? (mode === "local-dev" ? 8080 : 80),
      ...(mode === "single-server" ? { proxyHttps: 443 } : {}),
      web: opts.webPort ?? 3000,
      supabaseApi: opts.supabaseApiPort ?? 54321,
      postgres: opts.postgresPort ?? 54322,
      ...(mode === "local-dev" ? { supabaseStudio: 54323, inbucket: 54324 } : {}),
    },
    budgets: {
      maxWorkerMemoryMiB: opts.maxWorkerMemoryMiB ?? 2048,
      maxCacheBytes: opts.maxCacheBytes ?? 2 * 1024 * 1024 * 1024,
      lowDiskWarningBytes: opts.lowDiskWarningBytes ?? 1024 * 1024 * 1024,
      workerGracePeriodMs: 15_000,
    },
    externalSupabaseUrl: opts.externalSupabaseUrl ?? null,
    externalObjectStorageEndpoint: opts.externalObjectStorageEndpoint ?? null,
    externalObjectStorageBucket: opts.externalObjectStorageBucket ?? null,
    createdAt: now,
    updatedAt: now,
  });

  const secrets: SelfHostSecrets = SelfHostSecretsSchema.parse({
    operatorEnrollmentSecret: generateSecret(32),
    sessionSecret: generateSecret(32),
    postgresPassword: generateSecret(24),
    jwtSecret: generateSecret(32),
    webhookSecret: generateSecret(32),
    previewSigningSecret: generateSecret(32),
    backupKeyId,
  });

  const file: StoredSelfHostConfigFile = { config, secrets };
  await ensureInstallationDirectories(config);
  await writeRestrictiveFile(resolvedConfigPath, `${JSON.stringify(file, null, 2)}\n`);
  return { file, created: true, keyCreated };
}

export async function ensureInstallationDirectories(config: SelfHostConfig): Promise<void> {
  const dirs = [
    config.dataDir,
    path.join(config.dataDir, "studio-files"),
    path.join(config.dataDir, "objects"),
    path.join(config.dataDir, "snapshots"),
    path.join(config.dataDir, "cache", "deps"),
    path.join(config.dataDir, "cache", "builds"),
    path.join(config.dataDir, "logs"),
    path.join(config.dataDir, "state"),
    config.backupDir,
  ];
  for (const dir of dirs) {
    await fs.mkdir(dir, { recursive: true });
  }
}

export async function saveSelfHostConfig(
  configPath: string,
  file: StoredSelfHostConfigFile,
): Promise<void> {
  const updated: StoredSelfHostConfigFile = {
    config: { ...file.config, updatedAt: new Date().toISOString() },
    secrets: file.secrets,
  };
  await writeRestrictiveFile(configPath, `${JSON.stringify(updated, null, 2)}\n`);
}
