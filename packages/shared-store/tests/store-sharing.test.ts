import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  detectVolumeCapabilities,
  discoverPnpmStore,
  discoverPnpmStoreDetailed,
  measureDependencySharing,
} from "../src/index.js";

const tempDirs: string[] = [];

async function makeTempDir(name: string) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), `orbit-store-${name}-`));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) await fs.rm(dir, { recursive: true, force: true });
  }
});

describe("@orbit/shared-store capabilities, discovery, and hard-link sharing", () => {
  it("probes volume capabilities strictly inside disposable Orbit temp directory", async () => {
    const root = await makeTempDir("caps");
    const probeBase = path.join(root, "probes");
    const vol = await detectVolumeCapabilities({
      targetPath: root,
      probeBaseDir: probeBase,
      allowMutationProbe: true,
    });
    expect(vol.volumeId).toBeTruthy();
    expect(vol.supportsHardLinks).toBe(true);
    expect(vol.supportsCopyOnWrite).toBe("unknown");
    // Ensure probe files were cleaned up
    const remaining = await fs.readdir(probeBase);
    expect(remaining).toHaveLength(0);
  });

  it("distinguishes real hard-linked shared identities from distinct copied files", async () => {
    const root = await makeTempDir("sharing");
    const storeBlob = path.join(root, "store-blob.js");
    const p1 = path.join(root, "proj-1");
    const p2 = path.join(root, "proj-2");
    await fs.mkdir(path.join(p1, "node_modules", "pkg"), { recursive: true });
    await fs.mkdir(path.join(p2, "node_modules", "pkg"), { recursive: true });
    await fs.writeFile(storeBlob, Buffer.alloc(16_384, 0x61));

    await fs.link(storeBlob, path.join(p1, "node_modules", "pkg", "index.js"));
    await fs.link(storeBlob, path.join(p2, "node_modules", "pkg", "index.js"));

    const sharedRep = await measureDependencySharing({
      projectId: null,
      scopePath: root,
      projectDirs: [p1, p2],
      backend: "pnpm",
      storePath: root,
    });
    expect(sharedRep.sharingState).toBe("SHARED_FILE_IDENTITY_CONFIRMED");
    expect(sharedRep.observedMultiProjectSharing).toBe(true);
    expect(BigInt(sharedRep.totalLogicalBytes)).toBeGreaterThan(
      BigInt(sharedRep.uniqueIdentityBytes),
    );
    expect(sharedRep.sharedFileCount).toBe(2);

    // Distinct copies must NOT be claimed as shared!
    const p3 = path.join(root, "proj-3");
    await fs.mkdir(path.join(p3, "node_modules", "pkg"), { recursive: true });
    await fs.writeFile(
      path.join(p3, "node_modules", "pkg", "index.js"),
      Buffer.alloc(16_384, 0x61),
    );

    const distinctRep = await measureDependencySharing({
      projectId: "p3",
      scopePath: p3,
      projectDirs: [p3],
      backend: "npm",
      storePath: null,
    });
    expect(distinctRep.sharingState).toBe("DISTINCT_FILE_IDENTITIES");
    expect(distinctRep.sharedFileCount).toBe(0);
  });

  it("discovers effective pnpm store path safely using isolated --store-dir", async () => {
    const root = await makeTempDir("discover");
    const storeDir = path.join(root, "isolated-store");
    await fs.mkdir(storeDir, { recursive: true });
    const canonicalStoreBase = await fs.realpath(storeDir).catch(() => storeDir);

    const detailed = await discoverPnpmStoreDetailed({
      cwd: root,
      explicitStoreDir: storeDir,
      allowMutationProbe: false,
      measureUsage: true,
    });
    expect(
      detailed.store,
      `pnpm store discovery failed (exe=${detailed.executablePath}, kind=${detailed.invocationKind}, verExit=${detailed.versionExitCode}, pathExit=${detailed.storePathExitCode}, reason=${detailed.failureReason}, stderr=${detailed.stderr})`,
    ).not.toBeNull();
    expect(detailed.versionExitCode).toBe(0);
    const discovered = detailed.store;
    expect(discovered?.identity.backend).toBe("pnpm");
    const discoveredNorm = (discovered?.identity.canonicalPath ?? "").toLowerCase();
    const baseNorm = canonicalStoreBase.toLowerCase();
    const rawBaseNorm = storeDir.toLowerCase();
    // pnpm >= 10 appends a store-version subdirectory (e.g. \v11) to --store-dir
    expect(
      discoveredNorm === baseNorm ||
        discoveredNorm.startsWith(`${baseNorm}${path.sep}`) ||
        discoveredNorm === rawBaseNorm ||
        discoveredNorm.startsWith(`${rawBaseNorm}${path.sep}`),
    ).toBe(true);
    expect(discovered?.health.status).toBeDefined();
  });
});
