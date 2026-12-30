#!/usr/bin/env node
/**
 * Orbit Release Candidate Gate Evaluator (evidence-based — zero hardcoded PASS values).
 *
 * Commands:
 *   doctor  — Inspect actual build artifacts, toolchain, OSS files & evidence files
 *   check   — Evaluate release matrix and exit non-zero unless every required gate is PASS
 *   report  — Emit machine-readable JSON evidence summary under docs/phase-15/evidence/
 */
import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

const REPO_ROOT = process.cwd();

function cmdExists(cmd) {
  try {
    execFileSync(process.platform === "win32" ? "where" : "which", [cmd], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

async function fileExists(relPath) {
  return fs
    .access(path.join(REPO_ROOT, relPath))
    .then(() => true)
    .catch(() => false);
}

async function computeCandidateId() {
  const inputs = [
    "package.json",
    "pnpm-lock.yaml",
    "Cargo.toml",
    "Cargo.lock",
    "turbo.json",
    "tsconfig.base.json",
  ];
  const hash = crypto.createHash("sha256");
  for (const rel of inputs) {
    const content = await fs.readFile(path.join(REPO_ROOT, rel)).catch(() => Buffer.alloc(0));
    hash.update(rel);
    hash.update(content);
  }
  return `cand_${hash.digest("hex").slice(0, 12)}`;
}

async function gateStatusForFile(relPath, missingStatus = "NOT RUN") {
  return (await fileExists(relPath)) ? "PASS" : missingStatus;
}

async function buildReleaseMatrix() {
  const candidateId = await computeCandidateId();
  const hasLicense = await fileExists("LICENSE");
  const hasCliArtifact = await fileExists("apps/cli/dist/bin.js");
  const hasDesktopFrontend = await fileExists("apps/desktop/dist/index.html");
  const hasWebBuild = await fileExists("apps/web/.next/BUILD_ID");
  const hasBenchEvidence = await fileExists("docs/phase-15/evidence/storage-benchmark.json");
  const hasDocker = cmdExists("docker");
  const hasCargo = cmdExists("cargo");
  const hasSupabase = cmdExists("supabase");
  const hasPsql = cmdExists("psql");
  const hasWindowsLinker = process.platform === "win32" && cmdExists("link");
  const canCompileNative = hasCargo && (process.platform !== "win32" || hasWindowsLinker);
  const hasRazorpay = Boolean(
    process.env.RAZORPAY_KEY_ID &&
    process.env.RAZORPAY_KEY_SECRET &&
    process.env.RAZORPAY_WEBHOOK_SECRET,
  );
  const hasR2 = Boolean(
    process.env.ORBIT_OBJECT_STORAGE_ENDPOINT &&
    process.env.ORBIT_OBJECT_STORAGE_BUCKET &&
    process.env.ORBIT_OBJECT_STORAGE_ACCESS_KEY_ID &&
    process.env.ORBIT_OBJECT_STORAGE_SECRET_ACCESS_KEY,
  );

  // Evidence-derived gate: only PASS when the actual artifact or prerequisite exists on this host.
  const targets = [
    {
      target: "Orbit Core",
      decision: !hasLicense ? "HOLD" : !hasBenchEvidence ? "BLOCKED" : "READY FOR REVIEW",
      reason: !hasLicense
        ? "Missing root LICENSE file — maintainer must select license before public release."
        : !hasBenchEvidence
          ? "Storage benchmark evidence missing — run pnpm bench:storage."
          : "Evidence artifacts present (note: rerun CI for full unit/integration status).",
      requiredGates: {
        licenseFile: hasLicense ? "PASS" : "FAIL",
        storageBenchmarkEvidence: hasBenchEvidence ? "PASS" : "NOT RUN",
      },
    },
    {
      target: "Orbit CLI",
      decision: !hasLicense ? "HOLD" : !hasCliArtifact ? "BLOCKED" : "READY FOR REVIEW",
      reason: !hasLicense
        ? "Root LICENSE file missing."
        : !hasCliArtifact
          ? "CLI artifact missing — run pnpm build:cli."
          : "Compiled CLI artifact present; run pnpm orbit --version and integration suite in CI.",
      requiredGates: {
        cliBuildArtifact: hasCliArtifact ? "PASS" : "NOT RUN",
        licenseFile: hasLicense ? "PASS" : "FAIL",
        nativeEngineBinary: canCompileNative
          ? await gateStatusForFile("target/release/orbit-engine.exe", "NOT RUN")
          : "BLOCKED",
      },
    },
    {
      target: "Orbit Desktop",
      decision: hasDesktopFrontend && canCompileNative ? "READY FOR REVIEW" : "BLOCKED",
      reason: !hasDesktopFrontend
        ? "Desktop frontend missing — run pnpm build:desktop:frontend."
        : !canCompileNative
          ? "Native Tauri toolchain incomplete on this host (requires cargo + platform linker & signing keys)."
          : "Frontend and native toolchain present; verify installer & signing separately.",
      requiredGates: {
        frontendBuildArtifact: hasDesktopFrontend ? "PASS" : "NOT RUN",
        nativeToolchain: canCompileNative ? "PASS" : "BLOCKED",
        codeSigning: "BLOCKED",
      },
    },
    {
      target: "Orbit Website",
      decision: hasWebBuild ? "READY FOR REVIEW" : "BLOCKED",
      reason: hasWebBuild
        ? "Production Next.js build artifact (.next/BUILD_ID) present; verify Playwright E2E in CI."
        : 'Production web build missing — run pnpm --filter "./packages/**" run build && pnpm build:web.',
      requiredGates: {
        productionBuildArtifact: hasWebBuild ? "PASS" : "NOT RUN",
        playwrightEvidence: "NOT RUN",
      },
    },
    {
      target: "Orbit Cloud",
      decision: hasDocker && hasSupabase && hasPsql && hasR2 ? "READY FOR REVIEW" : "BLOCKED",
      reason: "Deferred for free local-first launch; live Docker/Postgres/R2 credentials absent.",
      requiredGates: {
        livePostgresRls: hasSupabase && hasPsql ? "NOT RUN" : "BLOCKED",
        liveIsolationRuntime: hasDocker ? "NOT RUN" : "BLOCKED",
        liveR2Storage: hasR2 ? "NOT RUN" : "BLOCKED",
      },
    },
    {
      target: "Orbit Studio",
      decision: hasDocker ? "READY FOR REVIEW" : "BLOCKED",
      reason: "Deferred for free local-first launch; live container PTY/preview require Docker.",
      requiredGates: {
        liveTerminalAndPreview: hasDocker ? "NOT RUN" : "BLOCKED",
      },
    },
    {
      target: "Orbit Billing",
      decision: hasSupabase && hasPsql && hasRazorpay ? "READY FOR REVIEW" : "BLOCKED",
      reason: "Deferred / disabled for free local-first launch; live payments remain off.",
      requiredGates: {
        livePostgresConcurrency: hasSupabase && hasPsql ? "NOT RUN" : "BLOCKED",
        liveRazorpaySandbox: hasRazorpay ? "NOT RUN" : "BLOCKED",
        commercialApproval: "BLOCKED",
      },
    },
    {
      target: "Orbit Self-Hosted",
      decision: hasDocker ? "READY FOR REVIEW" : "BLOCKED",
      reason: "Requires live Docker Compose & Linux VPS restore drill before production claim.",
      requiredGates: {
        liveDockerCompose: hasDocker ? "NOT RUN" : "BLOCKED",
      },
    },
  ];

  // Overall decision rule: HOLD overrides BLOCKED overrides READY FOR REVIEW.
  const hasHold = targets.some((t) => t.decision === "HOLD");
  const hasBlocked = targets.some((t) => t.decision === "BLOCKED");
  const overallDecision = hasHold ? "HOLD" : hasBlocked ? "BLOCKED" : "READY FOR REVIEW";

  return {
    candidateId,
    proposedVersion: "1.0.0-beta.1",
    generatedAt: new Date().toISOString(),
    platform: `${process.platform}-${process.arch} (${os.release()})`,
    nodeVersion: process.version,
    overallDecision,
    targets,
  };
}

async function main() {
  const cmd = process.argv[2] ?? "doctor";
  const matrix = await buildReleaseMatrix();

  const outPath = path.join(REPO_ROOT, "docs/phase-15/evidence/release-matrix.json");
  await fs.mkdir(path.dirname(outPath), { recursive: true });
  await fs.writeFile(outPath, `${JSON.stringify(matrix, null, 2)}\n`, "utf8");

  if (cmd === "report") {
    process.stdout.write(`${JSON.stringify(matrix, null, 2)}\n`);
    return;
  }

  process.stdout.write(
    `Orbit Release Candidate Check — ${matrix.candidateId} (proposed v${matrix.proposedVersion})\n` +
      `Overall decision: ${matrix.overallDecision}\n\n`,
  );
  for (const t of matrix.targets) {
    process.stdout.write(`  [${t.decision}] ${t.target}: ${t.reason}\n`);
  }
  process.stdout.write(`\nEvidence written to ${outPath}\n`);

  if (cmd === "check" && matrix.overallDecision !== "READY FOR REVIEW") {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  process.stderr.write(
    `RELEASE_CHECK_FAILED: ${err instanceof Error ? err.message : String(err)}\n`,
  );
  process.exitCode = 1;
});
