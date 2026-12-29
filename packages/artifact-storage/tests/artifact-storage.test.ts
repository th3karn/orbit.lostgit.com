import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { CloudflareR2StorageProvider, LocalPrivateObjectStorageProvider } from "../src/index.js";

const tempDirs: string[] = [];
afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) await fs.rm(dir, { recursive: true, force: true });
  }
});

describe("@orbit/artifact-storage local private provider & R2 boundary", () => {
  it("stores verified artifacts, blocks cross-tenant reads, detects corruption, and preserves retained objects in dry-run GC", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "orbit-art-store-"));
    tempDirs.push(dir);
    const store = new LocalPrivateObjectStorageProvider(dir);

    const manifest = await store.putVerifiedObject({
      objectId: "art_test_01",
      tenantId: "tenant-A",
      projectId: "proj-1",
      trustClass: "studio-saved",
      producerBuildId: "bld_1",
      producerAttemptId: "att_1",
      cacheKey: "ck-1",
      files: [{ relativePath: "dist/index.js", content: Buffer.from("export const ok = true;\n") }],
      retained: true,
    });
    expect(manifest.totalBytes).toBeGreaterThan(0);

    // Cross-tenant read returns null without revealing existence.
    expect(
      await store.getVerifiedObject({ objectId: "art_test_01", expectedTenantId: "tenant-B" }),
    ).toBeNull();

    // Valid tenant read verifies integrity.
    const read = await store.getVerifiedObject({
      objectId: "art_test_01",
      expectedTenantId: "tenant-A",
    });
    expect(read?.files[0]?.content.toString("utf8")).toContain("ok = true");

    // Retained artifact must be preserved by dry-run GC even if cache key is inactive.
    const gc = await store.dryRunGarbageCollect({ activeCacheKeys: new Set() });
    expect(gc.preservedRetained).toContain("art_test_01");
    expect(gc.eligibleForRemoval).toEqual([]);

    // Tampered file fails verification cleanly.
    await store.corruptObjectForTest("art_test_01", "dist/index.js");
    await expect(
      store.getVerifiedObject({ objectId: "art_test_01", expectedTenantId: "tenant-A" }),
    ).rejects.toThrow("CORRUPT");

    // Unconfigured R2 fails closed.
    const r2 = new CloudflareR2StorageProvider({});
    expect(r2.configured).toBe(false);
    await expect(r2.dryRunGarbageCollect({ activeCacheKeys: new Set() })).rejects.toThrow(
      "not configured",
    );
  });
});
