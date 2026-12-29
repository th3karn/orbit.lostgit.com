import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { LocalPrivateObjectStorageProvider } from "../packages/artifact-storage/dist/index.js";
import { BuildSpecSchema } from "../packages/build-contracts/dist/index.js";
import { SharedBuildCoordinator, executeWorkerBuild } from "../services/build-worker/dist/index.js";

async function main() {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), "orbit-p12-bench-"));
  try {
    const store = new LocalPrivateObjectStorageProvider(path.join(base, "store"));
    const coordinator = new SharedBuildCoordinator(store);
    const files = Array.from({ length: 20 }, (_, i) => ({
      path: `src/mod-${i}.ts`,
      content: Buffer.from(`export const value_${i} = ${i};\n`.repeat(50)),
    }));
    const compileFn = async () => {
      // Deterministic lightweight synthetic compilation (no artificial sleeps).
      const bundled = files.map((f) => f.content.toString("utf8")).join("\n");
      return [{ relativePath: "dist/bundle.js", content: Buffer.from(bundled, "utf8") }];
    };

    const mkSpec = (key) =>
      BuildSpecSchema.parse({
        idempotencyKey: key,
        tenantId: "bench-tenant",
        workspaceId: "bench-ws",
        projectId: "bench-proj",
        actorUserId: "bench-user",
        source: { kind: "studio-snapshot", snapshotId: "s1", revisionDigest: "a".repeat(64) },
        target: { framework: "typescript" },
        runtime: {
          imageDigest: "local-node",
          os: process.platform,
          arch: process.arch,
          nodeVersion: process.version,
          nodeAbi: process.versions.modules,
          packageManager: "pnpm",
          packageManagerVersion: "12.31.0",
        },
        installation: { lockfileDigest: "bench-lf" },
        environment: { publicBuildEnv: {}, secretReferenceNames: [] },
        execution: {},
        outputs: { declaredPaths: ["dist"], artifactKind: "library-dist" },
        cache: { mode: "read-write", deterministicEligible: true },
      });

    const tCold0 = performance.now();
    const cold = await executeWorkerBuild(coordinator, {
      workerId: "bench-A",
      workerRoot: path.join(base, "wA"),
      spec: mkSpec("bench-cold-001"),
      sourceFiles: files,
      configDigest: "cfg1",
      compileFn,
    });
    const coldMs = performance.now() - tCold0;

    const hitTimes = [];
    for (let i = 0; i < 5; i++) {
      const t0 = performance.now();
      const hit = await executeWorkerBuild(coordinator, {
        workerId: "bench-B",
        workerRoot: path.join(base, `wB-${i}`),
        spec: mkSpec(`bench-hit-00${i}`),
        sourceFiles: files,
        configDigest: "cfg1",
        compileFn,
      });
      hitTimes.push({
        run: i + 1,
        outcome: hit.cacheOutcome,
        ms: Number((performance.now() - t0).toFixed(2)),
      });
    }

    console.log(
      JSON.stringify(
        {
          suite: "phase-12-local-two-worker-cache",
          platform: `${process.platform}-${process.arch}`,
          node: process.version,
          coldBuildMs: Number(coldMs.toFixed(2)),
          coldOutcome: cold.cacheOutcome,
          artifactBytes: cold.manifest?.totalBytes ?? null,
          warmRestoreRuns: hitTimes,
          note: "Local isolated os.tmpdir() deterministic fixture only; does not represent networked Cloudflare R2 or remote container latency.",
        },
        null,
        2,
      ),
    );
  } finally {
    await fs.rm(base, { recursive: true, force: true });
  }
}

main();
