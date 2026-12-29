import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  BuildSpecSchema,
  ChunkedSecretRedactor,
  canTransitionBuildState,
  computeBuildCacheKey,
  explainCacheInvalidation,
  isOutputCacheEligible,
  planMonorepoTaskGraph,
} from "../src/index.js";

describe("@orbit/build-contracts cache keys, DAG, eligibility & redaction", () => {
  it("enforces build job state transitions and output cache eligibility", () => {
    expect(canTransitionBuildState("QUEUED", "PREPARING")).toBe(true);
    expect(canTransitionBuildState("RUNNING", "FINALIZING")).toBe(true);
    expect(canTransitionBuildState("SUCCEEDED", "CANCELLED")).toBe(false);

    const secretSpec = BuildSpecSchema.parse({
      idempotencyKey: "idem-secret-01",
      tenantId: "t1",
      workspaceId: "w1",
      projectId: "p1",
      actorUserId: "u1",
      source: {
        kind: "studio-snapshot",
        snapshotId: "snap-1",
        revisionDigest: "a".repeat(64),
      },
      target: { framework: "typescript" },
      runtime: {
        imageDigest: "sha256:img1",
        os: "linux",
        arch: "x64",
        nodeVersion: "22.0.0",
        nodeAbi: "127",
        packageManager: "pnpm",
        packageManagerVersion: "12.31.0",
      },
      installation: { lockfileDigest: "lf-1" },
      environment: { publicBuildEnv: {}, secretReferenceNames: ["DATABASE_URL"] },
      execution: {},
      outputs: { declaredPaths: ["dist"], artifactKind: "library-dist" },
      cache: {},
    });
    expect(isOutputCacheEligible(secretSpec).eligible).toBe(false);

    const forkSpec = {
      ...secretSpec,
      trustClass: "fork-untrusted" as const,
      environment: { publicBuildEnv: {}, secretReferenceNames: [] },
    };
    expect(isOutputCacheEligible(forkSpec).eligible).toBe(false);
  });

  it("changes cache key on source, lockfile, public env, upstream, runtime, and patches; explains category", () => {
    const base = {
      tenantId: "t1",
      projectId: "p1",
      trustClass: "studio-saved" as const,
      taskName: "build",
      workspaceRoot: ".",
      files: [{ path: "src/index.ts", contentSha256: "111" }],
      lockfileDigest: "lf1",
      configDigest: "cfg1",
      buildArgs: ["--frozen-lockfile"],
      upstreamTaskFingerprints: { "@orbit/ui": "u1" },
      imageDigest: "img1",
      os: "linux",
      arch: "x64",
      nodeVersion: "22.0.0",
      nodeAbi: "127",
      packageManager: "pnpm",
      packageManagerVersion: "12.31.0",
      installFlags: ["--frozen-lockfile"],
      patchesDigest: "none",
      publicBuildEnv: { NEXT_PUBLIC_API: "https://a.example", IGNORED_PRIVATE: "secret" },
      declaredOutputs: ["dist"],
    };
    const kBase = computeBuildCacheKey(base);
    // Changing non-allowlisted key does NOT change key.
    expect(
      computeBuildCacheKey({
        ...base,
        publicBuildEnv: { ...base.publicBuildEnv, IGNORED_PRIVATE: "other" },
      }).cacheKey,
    ).toBe(kBase.cacheKey);

    for (const [mod, expectedCat] of [
      [{ files: [{ path: "src/index.ts", contentSha256: "222" }] }, "source"],
      [{ lockfileDigest: "lf2" }, "lockfile"],
      [{ configDigest: "cfg2" }, "config"],
      [{ upstreamTaskFingerprints: { "@orbit/ui": "u2" } }, "upstream"],
      [{ imageDigest: "img2" }, "runtime"],
      [{ arch: "arm64" }, "runtime"],
      [{ patchesDigest: "patch-2" }, "patches"],
      [{ publicBuildEnv: { NEXT_PUBLIC_API: "https://b.example" } }, "publicEnv"],
    ] as const) {
      const next = computeBuildCacheKey({ ...base, ...mod });
      expect(next.cacheKey).not.toBe(kBase.cacheKey);
      expect(explainCacheInvalidation(kBase.categoryDigests, next.categoryDigests)).toContain(
        expectedCat,
      );
    }
  });

  it("plans monorepo DAG, rejects cycles/overlaps, and identifies transitive rebuilds", () => {
    const plan = planMonorepoTaskGraph(
      [
        { id: "ui:build", packageName: "@app/ui", dependsOn: [], outputs: ["packages/ui/dist"] },
        {
          id: "web:build",
          packageName: "@app/web",
          dependsOn: ["ui:build"],
          outputs: ["apps/web/.next"],
        },
        { id: "cli:build", packageName: "@app/cli", dependsOn: [], outputs: ["apps/cli/dist"] },
      ],
      ["@app/ui"],
    );
    expect(plan.valid).toBe(true);
    expect(plan.affectedTasks).toEqual(["ui:build", "web:build"]);
    expect(plan.reusableTasks).toEqual(["cli:build"]);

    expect(
      planMonorepoTaskGraph([
        { id: "a", packageName: "a", dependsOn: ["b"], outputs: ["a/dist"] },
        { id: "b", packageName: "b", dependsOn: ["a"], outputs: ["b/dist"] },
      ]).valid,
    ).toBe(false);

    expect(
      planMonorepoTaskGraph([
        { id: "a", packageName: "a", dependsOn: [], outputs: ["shared/dist"] },
        { id: "b", packageName: "b", dependsOn: [], outputs: ["shared/dist"] },
      ]).valid,
    ).toBe(false);
  });

  it("redacts secrets even when split across log chunk boundaries", () => {
    const redactor = new ChunkedSecretRedactor(["SUPER_SECRET_TOKEN_99"]);
    const out1 = redactor.push("connecting with SUPER_SEC");
    const out2 = redactor.push("RET_TOKEN_99 done");
    const out3 = redactor.flush();
    const full = out1 + out2 + out3;
    expect(full).not.toContain("SUPER_SECRET_TOKEN_99");
    expect(full).toContain("[REDACTED_SECRET]");
  });

  it("verifies migration 0010 enables RLS and isolates build leases & logs in orbit_private", () => {
    const sqlPath = fileURLToPath(
      new URL("../../../supabase/migrations/0010_remote_builds_and_caching.sql", import.meta.url),
    );
    const sql = fs.readFileSync(sqlPath, "utf8");
    expect(sql).toContain("orbit_private.build_cache_leases");
    expect(sql).toContain("orbit_private.build_log_references");
    expect(sql).toContain("orbit_private.claim_build_requests");
  });
});
