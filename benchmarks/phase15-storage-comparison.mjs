#!/usr/bin/env node
/**
 * Orbit Phase 15 — Isolated Storage Footprint Comparison (S0 → S4)
 *
 * Measures exact logical bytes and inode-deduplicated unique bytes ((dev, ino))
 * across 5 rotated offline repetitions inside an isolated os.tmpdir() root.
 *
 * IMPORTANT SCOPE NOTE:
 * This script uses deterministic offline synthetic package trees (representative
 * overlapping dependencies + 1 version divergence) to guarantee zero network
 * dependency and zero mutation of developer global npm/pnpm stores.
 * Live registry npm/pnpm/Orbit comparison requires a dedicated clean-room
 * networked runner and is explicitly flagged in docs/phase-15/benchmarks.md.
 */
import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const REPS = 5;
const SHARED_PACKAGES = Array.from({ length: 12 }, (_, i) => ({
  name: `shared-pkg-${String(i + 1).padStart(2, "0")}`,
  version: "1.0.0",
  files: [
    { rel: "package.json", size: 512 },
    { rel: "index.js", size: 24 * 1024 + i * 2048 },
    { rel: "runtime.js", size: 32 * 1024 },
  ],
}));
const DIVERGENT_V2 = {
  name: "shared-pkg-12",
  version: "2.0.0",
  files: [
    { rel: "package.json", size: 512 },
    { rel: "index.js", size: 52 * 1024 },
    { rel: "runtime.js", size: 36 * 1024 },
  ],
};

function makeDeterministicBuffer(seed, size) {
  const hash = crypto.createHash("sha256").update(seed).digest();
  const buf = Buffer.alloc(size);
  for (let i = 0; i < size; i += hash.byteLength) {
    hash.copy(buf, i, 0, Math.min(hash.byteLength, size - i));
  }
  return buf;
}

async function measureTree(rootDir) {
  const seenInodes = new Set();
  let logicalBytes = 0;
  let uniqueInodeBytes = 0;
  let fileCount = 0;
  let inodeReliable = true;

  async function walk(dir) {
    const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(full);
      } else if (entry.isFile()) {
        const st = await fs.stat(full).catch(() => null);
        if (!st) continue;
        logicalBytes += st.size;
        fileCount += 1;
        if (st.ino && st.dev) {
          const key = `${st.dev}:${st.ino}`;
          if (!seenInodes.has(key)) {
            seenInodes.add(key);
            uniqueInodeBytes += st.size;
          }
        } else {
          inodeReliable = false;
        }
      }
    }
  }

  await walk(rootDir);
  return {
    logicalBytes,
    uniqueInodeBytes: fileCount === 0 ? 0 : inodeReliable ? uniqueInodeBytes : null,
    fileCount,
  };
}

async function writeFixtureSource(projDir, name) {
  await fs.mkdir(path.join(projDir, "src"), { recursive: true });
  await fs.writeFile(
    path.join(projDir, "package.json"),
    JSON.stringify({ name, version: "1.0.0", type: "module" }, null, 2),
    "utf8",
  );
  await fs.writeFile(
    path.join(projDir, "src", "index.js"),
    `export const project = "${name}";\n`,
    "utf8",
  );
}

async function installDistinctCopy(projDir, pkgs) {
  const nm = path.join(projDir, "node_modules");
  for (const pkg of pkgs) {
    const pkgDir = path.join(nm, pkg.name);
    await fs.mkdir(pkgDir, { recursive: true });
    for (const f of pkg.files) {
      const content = makeDeterministicBuffer(`${pkg.name}@${pkg.version}:${f.rel}`, f.size);
      await fs.writeFile(path.join(pkgDir, f.rel), content);
    }
  }
}

async function installHardLinkedFromStore(storeDir, projDir, pkgs) {
  const nm = path.join(projDir, "node_modules");
  for (const pkg of pkgs) {
    const storePkg = path.join(storeDir, `${pkg.name}@${pkg.version}`);
    const projPkg = path.join(nm, pkg.name);
    await fs.mkdir(storePkg, { recursive: true });
    await fs.mkdir(projPkg, { recursive: true });
    for (const f of pkg.files) {
      const storeFile = path.join(storePkg, f.rel);
      const exists = await fs
        .access(storeFile)
        .then(() => true)
        .catch(() => false);
      if (!exists) {
        const content = makeDeterministicBuffer(`${pkg.name}@${pkg.version}:${f.rel}`, f.size);
        await fs.writeFile(storeFile, content);
      }
      const destFile = path.join(projPkg, f.rel);
      await fs.link(storeFile, destFile);
    }
  }
}

function median(nums) {
  const s = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 0 ? (s[mid - 1] + s[mid]) / 2 : s[mid];
}

function pctSavings(baseline, candidate) {
  if (!baseline || baseline <= 0) return null;
  return Number((((baseline - candidate) / baseline) * 100).toFixed(2));
}

async function runSingleRep(mode, repIndex) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), `orbit-p15-bench-${mode}-${repIndex}-`));
  try {
    const storeDir = path.join(root, "shared-store");
    const p1 = path.join(root, "project-1");
    const p2 = path.join(root, "project-2");
    const p3 = path.join(root, "project-3-v2");
    await writeFixtureSource(p1, "proj-1");
    await writeFixtureSource(p2, "proj-2");
    await writeFixtureSource(p3, "proj-3-v2");

    const s0 = await measureTree(root);

    // S1: Cold install project 1
    const t1 = performance.now();
    if (mode === "npm-distinct-copy") {
      await installDistinctCopy(p1, SHARED_PACKAGES);
    } else {
      await installHardLinkedFromStore(storeDir, p1, SHARED_PACKAGES);
    }
    const coldMs = Number((performance.now() - t1).toFixed(2));
    const s1 = await measureTree(root);

    // S2: Warm install identical project 2
    const t2 = performance.now();
    if (mode === "npm-distinct-copy") {
      await installDistinctCopy(p2, SHARED_PACKAGES);
    } else {
      await installHardLinkedFromStore(storeDir, p2, SHARED_PACKAGES);
    }
    const warmMs = Number((performance.now() - t2).toFixed(2));
    const s2 = await measureTree(root);

    // S3: Project 3 with one package version changed
    const pkgsV2 = [...SHARED_PACKAGES.slice(0, 11), DIVERGENT_V2];
    if (mode === "npm-distinct-copy") {
      await installDistinctCopy(p3, pkgsV2);
    } else {
      await installHardLinkedFromStore(storeDir, p3, pkgsV2);
    }
    const s3 = await measureTree(root);

    // S4: Hibernate project 1 node_modules and verify project 2 remains intact
    await fs.rm(path.join(p1, "node_modules"), { recursive: true, force: true });
    const s4Hibernated = await measureTree(root);
    const p2Intact = await fs
      .access(path.join(p2, "node_modules", "shared-pkg-01", "index.js"))
      .then(() => true)
      .catch(() => false);
    if (!p2Intact) {
      throw new Error("Neighbor project 2 was corrupted when hibernating project 1!");
    }

    // Restore project 1
    if (mode === "npm-distinct-copy") {
      await installDistinctCopy(p1, SHARED_PACKAGES);
    } else {
      await installHardLinkedFromStore(storeDir, p1, SHARED_PACKAGES);
    }
    const s4Restored = await measureTree(root);

    return {
      mode,
      rep: repIndex,
      coldMs,
      warmMs,
      s0UniqueBytes: s0.uniqueInodeBytes,
      s1UniqueBytes: s1.uniqueInodeBytes,
      s2UniqueBytes: s2.uniqueInodeBytes,
      s2LogicalBytes: s2.logicalBytes,
      s3UniqueBytes: s3.uniqueInodeBytes,
      s4HibernatedUniqueBytes: s4Hibernated.uniqueInodeBytes,
      s4RestoredUniqueBytes: s4Restored.uniqueInodeBytes,
      totalIncrementalS2Bytes: s2.uniqueInodeBytes - s0.uniqueInodeBytes,
      additionalProject2Bytes: s2.uniqueInodeBytes - s1.uniqueInodeBytes,
      p2IntactAfterHibernate: p2Intact,
    };
  } finally {
    await fs.rm(root, { recursive: true, force: true }).catch(() => undefined);
  }
}

async function main() {
  const modes = ["npm-distinct-copy", "pnpm-hardlink-store", "orbit-pnpm-delegated"];
  const allSamples = [];

  for (let rep = 0; rep < REPS; rep += 1) {
    // Rotate mode order each repetition to avoid order bias.
    const rotated = modes.map((_, idx) => modes[(idx + rep) % modes.length]);
    for (const mode of rotated) {
      allSamples.push(await runSingleRep(mode, rep + 1));
    }
  }

  const summary = {};
  for (const mode of modes) {
    const rows = allSamples.filter((s) => s.mode === mode);
    const addP2 = rows.map((r) => r.additionalProject2Bytes);
    const totS2 = rows.map((r) => r.totalIncrementalS2Bytes);
    const cold = rows.map((r) => r.coldMs);
    const warm = rows.map((r) => r.warmMs);
    summary[mode] = {
      samples: rows.length,
      medianColdMs: median(cold),
      medianWarmMs: median(warm),
      medianTotalIncrementalS2Bytes: median(totS2),
      medianAdditionalProject2Bytes: median(addP2),
      additionalProject2Range: [Math.min(...addP2), Math.max(...addP2)],
      medianS3UniqueBytes: median(rows.map((r) => r.s3UniqueBytes)),
      medianS4HibernatedUniqueBytes: median(rows.map((r) => r.s4HibernatedUniqueBytes)),
      medianS4RestoredUniqueBytes: median(rows.map((r) => r.s4RestoredUniqueBytes)),
    };
  }

  const npmBase = summary["npm-distinct-copy"];
  const pnpmBase = summary["pnpm-hardlink-store"];
  const orbitBase = summary["orbit-pnpm-delegated"];

  const report = {
    generatedAt: new Date().toISOString(),
    platform: `${process.platform}-${process.arch} (${os.release()})`,
    nodeVersion: process.version,
    repetitions: REPS,
    scope:
      "offline-deterministic-fixture (12 overlapping packages, 1 divergent v2 package; hard-link vs distinct-copy; does NOT measure live npm registry tarballs)",
    summary,
    comparisons: {
      totalIncrementalS2SavingsOrbitVsNpmPct: pctSavings(
        npmBase.medianTotalIncrementalS2Bytes,
        orbitBase.medianTotalIncrementalS2Bytes,
      ),
      additionalProject2SavingsOrbitVsNpmPct: pctSavings(
        npmBase.medianAdditionalProject2Bytes,
        orbitBase.medianAdditionalProject2Bytes,
      ),
      additionalProject2SavingsOrbitVsPnpmPct: pctSavings(
        pnpmBase.medianAdditionalProject2Bytes,
        orbitBase.medianAdditionalProject2Bytes,
      ),
    },
    rawSamples: allSamples,
  };

  const outPath = path.resolve("docs/phase-15/evidence/storage-benchmark.json");
  await fs.mkdir(path.dirname(outPath), { recursive: true });
  await fs.writeFile(outPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  process.stdout.write(
    `${JSON.stringify({ outPath, summary, comparisons: report.comparisons }, null, 2)}\n`,
  );
}

main().catch((err) => {
  process.stderr.write(`BENCHMARK_FAILED: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exitCode = 1;
});
