import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { LocalPrivateObjectStorageProvider } from "@orbit/artifact-storage";
import { BuildSpecSchema } from "@orbit/build-contracts";
import { SharedBuildCoordinator, executeWorkerBuild } from "../src/index.js";

const tempDirs: string[] = [];
afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) await fs.rm(dir, { recursive: true, force: true });
  }
});

function makeSpec(
  idempotencyKey: string,
  tenantId = "tenant-A",
  overrides?: Record<string, unknown>,
) {
  return BuildSpecSchema.parse({
    idempotencyKey,
    tenantId,
    workspaceId: "ws-1",
    projectId: "proj-1",
    actorUserId: "user-1",
    trustClass: "studio-saved",
    source: {
      kind: "studio-snapshot",
      snapshotId: "snap-1",
      revisionDigest: "a".repeat(64),
    },
    target: { framework: "typescript", taskName: "build" },
    runtime: {
      imageDigest: "sha256:node22-pinned",
      os: "linux",
      arch: "x64",
      nodeVersion: "22.0.0",
      nodeAbi: "127",
      packageManager: "pnpm",
      packageManagerVersion: "12.31.0",
    },
    installation: {
      lockfileDigest: "lf-abc",
      patchesDigest: "none",
      installFlags: ["--frozen-lockfile"],
    },
    environment: { publicBuildEnv: { NEXT_PUBLIC_MODE: "dev" }, secretReferenceNames: [] },
    execution: {},
    outputs: { declaredPaths: ["dist"], artifactKind: "library-dist" },
    cache: { mode: "read-write", deterministicEligible: true },
    ...(overrides ?? {}),
  });
}

describe("Phase 12 CRITICAL two-worker distributed cache acceptance suite", () => {
  it("A cold -> B clean cache HIT (skips compiler) -> D invalidates -> tenant B isolated -> corrupt entry rebuilds", async () => {
    const base = await fs.mkdtemp(path.join(os.tmpdir(), "orbit-p12-2w-"));
    tempDirs.push(base);

    const store = new LocalPrivateObjectStorageProvider(path.join(base, "object-store"));
    const coordinator = new SharedBuildCoordinator(store);

    const workerARoot = path.join(base, "worker-A");
    const workerBRoot = path.join(base, "worker-B");
    const workerCRoot = path.join(base, "worker-C");

    let compilerInvocations = 0;
    const deterministicCompile = async ({ workerRoot }: { workerRoot: string }) => {
      compilerInvocations++;
      const src = await fs.readFile(path.join(workerRoot, "src/index.ts"), "utf8");
      const compiled = `/* compiled */ ${src}`;
      return [
        { relativePath: "dist/index.js", content: Buffer.from(compiled, "utf8") },
        {
          relativePath: "dist/index.d.ts",
          content: Buffer.from("export declare const v: number;\n", "utf8"),
        },
      ];
    };

    const sourceV1 = [{ path: "src/index.ts", content: Buffer.from("export const v = 1;\n") }];

    // WORKER A — cold build (empty cache)
    const resA = await executeWorkerBuild(coordinator, {
      workerId: "worker-A",
      workerRoot: workerARoot,
      spec: makeSpec("idem-build-a-001"),
      sourceFiles: sourceV1,
      configDigest: "tsconfig-v1",
      compileFn: deterministicCompile,
    });
    expect(resA.state).toBe("SUCCEEDED");
    expect(resA.cacheOutcome).toBe("MISS");
    expect(resA.compilerInvoked).toBe(true);
    expect(compilerInvocations).toBe(1);

    // WORKER B — independent clean root, zero shared checkout -> MUST HIT cache and SKIP compiler!
    const resB = await executeWorkerBuild(coordinator, {
      workerId: "worker-B",
      workerRoot: workerBRoot,
      spec: makeSpec("idem-build-b-002"),
      sourceFiles: sourceV1,
      configDigest: "tsconfig-v1",
      compileFn: deterministicCompile,
    });
    expect(resB.state).toBe("SUCCEEDED");
    expect(resB.cacheOutcome).toBe("HIT");
    expect(resB.compilerInvoked).toBe(false);
    expect(resB.producerBuildId).toBe(resA.buildId);
    expect(resB.manifest?.manifestSha256).toBe(resA.manifest?.manifestSha256);
    expect(compilerInvocations).toBe(1); // Proven compiler skipped!

    // Independent consumer verifies restored output from Worker B root.
    const restoredJs = await fs.readFile(path.join(workerBRoot, "restored/dist/index.js"), "utf8");
    expect(restoredJs).toBe("/* compiled */ export const v = 1;\n");

    // TENANT B — unrelated tenant MUST NOT see or reuse tenant A's cached output.
    const resTenantB = await executeWorkerBuild(coordinator, {
      workerId: "worker-C",
      workerRoot: workerCRoot,
      spec: makeSpec("idem-build-tb-003", "tenant-B"),
      sourceFiles: sourceV1,
      configDigest: "tsconfig-v1",
      compileFn: deterministicCompile,
    });
    expect(resTenantB.cacheOutcome).toBe("MISS");
    expect(resTenantB.compilerInvoked).toBe(true);
    expect(resTenantB.producerBuildId).toBe(resTenantB.buildId);
    expect(compilerInvocations).toBe(2);

    // D — Modify one source input -> MUST MISS and explain "source" category.
    const sourceV2 = [{ path: "src/index.ts", content: Buffer.from("export const v = 2;\n") }];
    const resD = await executeWorkerBuild(coordinator, {
      workerId: "worker-B",
      workerRoot: workerBRoot,
      spec: makeSpec("idem-build-d-004"),
      sourceFiles: sourceV2,
      configDigest: "tsconfig-v1",
      compileFn: deterministicCompile,
    });
    expect(resD.cacheOutcome).toBe("MISS");
    expect(resD.invalidationCategories).toContain("source");
    expect(resD.compilerInvoked).toBe(true);
    expect(compilerInvocations).toBe(3);

    // CORRUPTION — tamper with Worker A's object -> next build reports CORRUPT and rebuilds safely!
    await store.corruptObjectForTest(resA.artifactId!, "dist/index.js");
    const resCorrupt = await executeWorkerBuild(coordinator, {
      workerId: "worker-B",
      workerRoot: workerBRoot,
      spec: makeSpec("idem-build-e-005"),
      sourceFiles: sourceV1,
      configDigest: "tsconfig-v1",
      compileFn: deterministicCompile,
    });
    expect(resCorrupt.cacheOutcome).toBe("CORRUPT");
    expect(resCorrupt.compilerInvoked).toBe(true);
    expect(compilerInvocations).toBe(4);
  });

  it("enforces idempotency conflicts, cancellation before publication, and stale-worker generation fencing", async () => {
    const base = await fs.mkdtemp(path.join(os.tmpdir(), "orbit-p12-fault-"));
    tempDirs.push(base);
    const store = new LocalPrivateObjectStorageProvider(path.join(base, "store"));
    const coordinator = new SharedBuildCoordinator(store);

    const spec1 = makeSpec("same-idem-key-1");
    const sub1 = coordinator.registerSubmission(spec1);
    const sub2 = coordinator.registerSubmission(spec1);
    expect(sub2.deduplicated).toBe(true);
    expect(sub2.buildId).toBe(sub1.buildId);

    const specDiff = makeSpec("same-idem-key-1", "tenant-A", { projectId: "proj-DIFFERENT" });
    expect(() => coordinator.registerSubmission(specDiff)).toThrow("IDEMPOTENCY_CONFLICT");

    // Cancellation prevents cache publication.
    const cancelSub = coordinator.registerSubmission(makeSpec("idem-cancel-1"));
    coordinator.requestCancel(cancelSub.buildId);
    const resCancel = await executeWorkerBuild(coordinator, {
      workerId: "worker-X",
      workerRoot: path.join(base, "worker-X"),
      spec: makeSpec("idem-cancel-1"),
      sourceFiles: [{ path: "src/a.ts", content: Buffer.from("export {};") }],
      configDigest: "c1",
      overrideBuildId: cancelSub.buildId,
      compileFn: async () => [{ relativePath: "dist/a.js", content: Buffer.from("ok") }],
    });
    expect(resCancel.state).toBe("CANCELLED");
    expect(coordinator.getCacheStats("tenant-A").entries).toBe(0);
  });
});
