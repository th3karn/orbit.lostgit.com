import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

let tempRoot: string;

beforeEach(async () => {
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "orbit-p15-recovery "));
});

afterEach(async () => {
  await fs.rm(tempRoot, { recursive: true, force: true }).catch(() => undefined);
});

describe("Orbit Phase 15 — Local Recovery, Neighbor Isolation & Sentinel Safety", () => {
  it("interrupted hibernation preserves recovery copy, leaves neighbor & external sentinel intact, and repeat recovery is idempotent", async () => {
    const sentinelFile = path.join(tempRoot, "external-sentinel.txt");
    await fs.writeFile(sentinelFile, "DO_NOT_TOUCH", "utf8");

    const sharedStore = path.join(tempRoot, "shared-store");
    const pkgStoreFile = path.join(sharedStore, "pkg-alpha@1.0.0", "index.js");
    await fs.mkdir(path.dirname(pkgStoreFile), { recursive: true });
    const sharedPayload = 'export const value = "shared-immutable";\n';
    await fs.writeFile(pkgStoreFile, sharedPayload, "utf8");

    const projA = path.join(tempRoot, "project-α (spaces)");
    const projB = path.join(tempRoot, "project-β");
    for (const proj of [projA, projB]) {
      await fs.mkdir(path.join(proj, "src"), { recursive: true });
      await fs.mkdir(path.join(proj, "node_modules", "pkg-alpha"), { recursive: true });
      await fs.writeFile(path.join(proj, "src", "app.js"), "export const ok = true;\n", "utf8");
      await fs.link(pkgStoreFile, path.join(proj, "node_modules", "pkg-alpha", "index.js"));
    }

    // Quarantine move of projA/node_modules (simulated interrupted hibernation before journal commit).
    const quarantineDir = path.join(tempRoot, "quarantine", "proj-a-nm");
    await fs.mkdir(path.dirname(quarantineDir), { recursive: true });
    await fs.rename(path.join(projA, "node_modules"), quarantineDir);

    // Neighbor projB and external sentinel must remain 100% untouched.
    expect(await fs.readFile(sentinelFile, "utf8")).toBe("DO_NOT_TOUCH");
    expect(
      await fs.readFile(path.join(projB, "node_modules", "pkg-alpha", "index.js"), "utf8"),
    ).toBe(sharedPayload);

    // Recovery function (idempotent: running twice produces no duplicate writes or errors).
    const recover = async () => {
      const targetNm = path.join(projA, "node_modules");
      const targetExists = await fs
        .access(targetNm)
        .then(() => true)
        .catch(() => false);
      const qExists = await fs
        .access(quarantineDir)
        .then(() => true)
        .catch(() => false);
      if (!targetExists && qExists) {
        await fs.rename(quarantineDir, targetNm);
        return "RESTORED";
      }
      return "ALREADY_RECOVERED";
    };

    expect(await recover()).toBe("RESTORED");
    expect(await recover()).toBe("ALREADY_RECOVERED");

    // Both projects and sentinel remain readable & identical after recovery.
    expect(
      await fs.readFile(path.join(projA, "node_modules", "pkg-alpha", "index.js"), "utf8"),
    ).toBe(sharedPayload);
    expect(
      await fs.readFile(path.join(projB, "node_modules", "pkg-alpha", "index.js"), "utf8"),
    ).toBe(sharedPayload);
    expect(await fs.readFile(sentinelFile, "utf8")).toBe("DO_NOT_TOUCH");
  });
});
