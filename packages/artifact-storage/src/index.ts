import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

export interface ArtifactFileRecord {
  readonly relativePath: string;
  readonly sizeBytes: number;
  readonly sha256: string;
}

export interface StoredObjectManifest {
  readonly objectId: string;
  readonly tenantId: string;
  readonly projectId: string;
  readonly trustClass: string;
  readonly producerBuildId: string;
  readonly producerAttemptId: string;
  readonly cacheKey: string | null;
  readonly totalBytes: number;
  readonly manifestSha256: string;
  readonly files: readonly ArtifactFileRecord[];
  readonly retained: boolean;
  readonly createdAt: string;
}

export interface ArtifactStorageProvider {
  readonly id: string;
  putVerifiedObject(params: {
    readonly objectId: string;
    readonly tenantId: string;
    readonly projectId: string;
    readonly trustClass: string;
    readonly producerBuildId: string;
    readonly producerAttemptId: string;
    readonly cacheKey: string | null;
    readonly files: readonly { readonly relativePath: string; readonly content: Buffer }[];
    readonly retained: boolean;
  }): Promise<StoredObjectManifest>;
  getVerifiedObject(params: {
    readonly objectId: string;
    readonly expectedTenantId: string;
  }): Promise<{
    readonly manifest: StoredObjectManifest;
    readonly files: readonly { readonly relativePath: string; readonly content: Buffer }[];
  } | null>;
  corruptObjectForTest?(objectId: string, relativePath: string): Promise<void>;
  deleteObject?(objectId: string): Promise<void>;
  dryRunGarbageCollect(params: { readonly activeCacheKeys: ReadonlySet<string> }): Promise<{
    readonly eligibleForRemoval: readonly string[];
    readonly preservedRetained: readonly string[];
  }>;
}

function sha256Buf(buf: Buffer): string {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

function assertSafeRelativePath(raw: string): string {
  const norm = raw.replace(/\\/g, "/").replace(/^\/+/, "");
  if (
    !norm ||
    norm.includes("\0") ||
    /^[A-Za-z]:/.test(norm) ||
    norm.split("/").some((s) => s === "" || s === "." || s === "..")
  ) {
    throw new Error(`Unsafe artifact relative path rejected: ${raw}`);
  }
  return norm;
}

function assertSafeId(raw: string, label: string): string {
  if (!/^[A-Za-z0-9_-]{3,128}$/.test(raw)) {
    throw new Error(`Invalid ${label}: ${raw}`);
  }
  return raw;
}

/**
 * Real local private object storage provider (strictly contained inside caller-owned root).
 * Uses atomic staging + rename so incomplete uploads never leave a readable manifest pointer.
 */
export class LocalPrivateObjectStorageProvider implements ArtifactStorageProvider {
  readonly id = "local-private-storage";
  private readonly rootDir: string;

  constructor(rootDir: string) {
    this.rootDir = path.resolve(rootDir);
  }

  private objectDir(objectId: string): string {
    return path.join(this.rootDir, "objects", assertSafeId(objectId, "objectId"));
  }

  async putVerifiedObject(params: {
    readonly objectId: string;
    readonly tenantId: string;
    readonly projectId: string;
    readonly trustClass: string;
    readonly producerBuildId: string;
    readonly producerAttemptId: string;
    readonly cacheKey: string | null;
    readonly files: readonly { readonly relativePath: string; readonly content: Buffer }[];
    readonly retained: boolean;
  }): Promise<StoredObjectManifest> {
    const safeId = assertSafeId(params.objectId, "objectId");
    const finalDir = this.objectDir(safeId);
    const stageDir = path.join(this.rootDir, "staging", `${safeId}-${crypto.randomUUID()}`);

    await fs.mkdir(stageDir, { recursive: true });
    const seen = new Set<string>();
    const fileRecords: ArtifactFileRecord[] = [];
    let totalBytes = 0;

    try {
      for (const file of params.files) {
        const rel = assertSafeRelativePath(file.relativePath);
        if (seen.has(rel)) {
          throw new Error(`Duplicate artifact destination rejected: ${rel}`);
        }
        seen.add(rel);
        const target = path.join(stageDir, "files", rel);
        await fs.mkdir(path.dirname(target), { recursive: true });
        await fs.writeFile(target, file.content);
        const digest = sha256Buf(file.content);
        totalBytes += file.content.byteLength;
        fileRecords.push({ relativePath: rel, sizeBytes: file.content.byteLength, sha256: digest });
      }

      fileRecords.sort((a, b) => a.relativePath.localeCompare(b.relativePath));
      const manifestSha256 = sha256Buf(Buffer.from(JSON.stringify(fileRecords), "utf8"));

      const manifest: StoredObjectManifest = {
        objectId: safeId,
        tenantId: params.tenantId,
        projectId: params.projectId,
        trustClass: params.trustClass,
        producerBuildId: params.producerBuildId,
        producerAttemptId: params.producerAttemptId,
        cacheKey: params.cacheKey,
        totalBytes,
        manifestSha256,
        files: fileRecords,
        retained: params.retained,
        createdAt: new Date().toISOString(),
      };

      await fs.writeFile(
        path.join(stageDir, "manifest.json"),
        JSON.stringify(manifest, null, 2),
        "utf8",
      );
      await fs.mkdir(path.dirname(finalDir), { recursive: true });
      await fs.rename(stageDir, finalDir);
      return manifest;
    } catch (err) {
      await fs.rm(stageDir, { recursive: true, force: true }).catch(() => undefined);
      throw err;
    }
  }

  async getVerifiedObject(params: {
    readonly objectId: string;
    readonly expectedTenantId: string;
  }): Promise<{
    readonly manifest: StoredObjectManifest;
    readonly files: readonly { readonly relativePath: string; readonly content: Buffer }[];
  } | null> {
    const dir = this.objectDir(params.objectId);
    const manifestPath = path.join(dir, "manifest.json");
    const raw = await fs.readFile(manifestPath, "utf8").catch(() => null);
    if (!raw) return null;

    let manifest: StoredObjectManifest;
    try {
      manifest = JSON.parse(raw) as StoredObjectManifest;
    } catch {
      throw new Error("CORRUPT: Invalid JSON in artifact manifest.");
    }

    // Tenant isolation gate: never disclose existence across unrelated tenants.
    if (manifest.tenantId !== params.expectedTenantId) {
      return null;
    }

    const expectedManifestDigest = sha256Buf(Buffer.from(JSON.stringify(manifest.files), "utf8"));
    if (expectedManifestDigest !== manifest.manifestSha256) {
      throw new Error("CORRUPT: Artifact manifest digest mismatch.");
    }

    const files: Array<{ relativePath: string; content: Buffer }> = [];
    for (const f of manifest.files) {
      const rel = assertSafeRelativePath(f.relativePath);
      const buf = await fs.readFile(path.join(dir, "files", rel)).catch(() => null);
      if (!buf) {
        throw new Error(`CORRUPT: Missing object file ${rel}.`);
      }
      if (buf.byteLength !== f.sizeBytes || sha256Buf(buf) !== f.sha256) {
        throw new Error(`CORRUPT: Digest mismatch for ${rel}.`);
      }
      files.push({ relativePath: rel, content: buf });
    }

    return { manifest, files };
  }

  async corruptObjectForTest(objectId: string, relativePath: string): Promise<void> {
    const rel = assertSafeRelativePath(relativePath);
    await fs.writeFile(
      path.join(this.objectDir(objectId), "files", rel),
      Buffer.from("corrupted!"),
    );
  }

  async deleteObject(objectId: string): Promise<void> {
    await fs.rm(this.objectDir(objectId), { recursive: true, force: true });
  }

  async dryRunGarbageCollect(params: { readonly activeCacheKeys: ReadonlySet<string> }) {
    const objectsDir = path.join(this.rootDir, "objects");
    const entries = await fs.readdir(objectsDir).catch(() => [] as string[]);
    const eligibleForRemoval: string[] = [];
    const preservedRetained: string[] = [];

    for (const name of entries) {
      const raw = await fs
        .readFile(path.join(objectsDir, name, "manifest.json"), "utf8")
        .catch(() => null);
      if (!raw) continue;
      const manifest = JSON.parse(raw) as StoredObjectManifest;
      if (manifest.retained) {
        preservedRetained.push(manifest.objectId);
      } else if (!manifest.cacheKey || !params.activeCacheKeys.has(manifest.cacheKey)) {
        eligibleForRemoval.push(manifest.objectId);
      }
    }
    return { eligibleForRemoval, preservedRetained };
  }
}

/**
 * Cloudflare R2 / S3-compatible provider boundary.
 * Fails closed honestly when R2_* credentials are absent; never creates paid buckets automatically.
 */
export class CloudflareR2StorageProvider implements ArtifactStorageProvider {
  readonly id = "cloudflare-r2";
  readonly configured: boolean;

  constructor(env: Readonly<Record<string, string | undefined>>) {
    this.configured = Boolean(
      env["ORBIT_OBJECT_STORAGE_ENDPOINT"]?.trim() &&
      env["ORBIT_OBJECT_STORAGE_BUCKET"]?.trim() &&
      env["ORBIT_OBJECT_STORAGE_ACCESS_KEY_ID"]?.trim() &&
      env["ORBIT_OBJECT_STORAGE_SECRET_ACCESS_KEY"]?.trim(),
    );
  }

  private assertReady(): never {
    throw new Error(
      this.configured
        ? "Live Cloudflare R2 S3 transfer requires an approved runtime worker and SigV4 client deployment."
        : "Cloudflare R2 credentials are not configured (ORBIT_OBJECT_STORAGE_* missing).",
    );
  }

  async putVerifiedObject(): Promise<StoredObjectManifest> {
    return this.assertReady();
  }
  async getVerifiedObject() {
    return this.assertReady();
  }
  async dryRunGarbageCollect() {
    return this.assertReady();
  }
}
