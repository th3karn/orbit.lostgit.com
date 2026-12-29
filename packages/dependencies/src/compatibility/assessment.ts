import fs from "node:fs/promises";
import path from "node:path";
import type {
  MigrationCandidate,
  MigrationCompatibility,
  MigrationRisk,
  Project,
} from "@orbit/types";
import { resolveProjectBackend } from "../adapters/capabilities.js";
import { parsePackageManifestFile } from "../index.js";

const NATIVE_PACKAGE_INDICATORS = new Set([
  "sharp",
  "prisma",
  "@prisma/client",
  "bcrypt",
  "better-sqlite3",
  "sqlite3",
  "canvas",
  "node-sass",
  "electron",
  "node-gyp",
  "esbuild",
  "swc",
  "@swc/core",
]);

const POSTINSTALL_SENSITIVE_PACKAGES = new Set([
  "prisma",
  "@prisma/client",
  "sharp",
  "esbuild",
  "puppeteer",
  "playwright",
  "electron",
  "husky",
]);

async function existsNonDir(filePath: string): Promise<boolean> {
  try {
    const st = await fs.lstat(filePath);
    return st.isFile() && !st.isSymbolicLink();
  } catch {
    return false;
  }
}

/**
 * Performs evidence-based `npm -> pnpm` migration compatibility assessment without mutating
 * any file or executing any script. Never guarantees migration safety solely from framework name.
 */
export async function assessProjectMigrationCompatibility(
  project: Project,
  allWorkspaceProjects: readonly Project[] = [],
): Promise<MigrationCandidate> {
  const risks: MigrationRisk[] = [];
  const manifestRes = await parsePackageManifestFile(path.join(project.path, "package.json"));
  const manifest = manifestRes.manifest;
  const sourceBackend = await resolveProjectBackend(project.path, manifest, project.lockfilePaths);

  const lockNames = new Set(project.lockfilePaths.map((p) => path.basename(p).toLowerCase()));
  const hasExistingPnpmLock = lockNames.has("pnpm-lock.yaml");

  const affectedMembers = allWorkspaceProjects
    .filter((p) => p.workspaceMembership.rootProjectId === project.id)
    .map((p) => p.path);

  if (!manifestRes.exists || !manifestRes.valid || !manifest) {
    risks.push({
      code: "INVALID_MANIFEST",
      severity: "blocker",
      category: "manifest",
      message: "Project package.json is missing or invalid JSON.",
      evidence: manifestRes.error ?? "unreadable package.json",
      recommendation: "Repair package.json before planning migration.",
    });
  }

  if (sourceBackend === "pnpm") {
    risks.push({
      code: "ALREADY_PNPM",
      severity: "info",
      category: "package-manager",
      message: "Project already uses pnpm.",
      evidence: "pnpm-lock.yaml or packageManager declaration detected",
      recommendation: "No migration needed; use `orbit install` or `orbit sharing`.",
    });
  } else if (sourceBackend === "yarn-classic" || sourceBackend === "yarn-modern") {
    risks.push({
      code: "YARN_MANUAL_REVIEW",
      severity: "blocker",
      category: "package-manager",
      message: `Phase 04 automated migration targets npm -> pnpm; "${sourceBackend}" requires manual review.`,
      evidence: `Detected backend: ${sourceBackend}`,
      recommendation: "Review yarn.lock and .yarnrc.yml manually before converting.",
    });
  } else if (sourceBackend === "bun" || sourceBackend === "unknown") {
    risks.push({
      code: "UNSUPPORTED_SOURCE_BACKEND",
      severity: "blocker",
      category: "package-manager",
      message: `Automated migration from "${sourceBackend}" to pnpm is unsupported in Phase 04.`,
      evidence: `Detected backend: ${sourceBackend}`,
      recommendation:
        "Maintain project with its current manager or generate a manual pnpm lockfile.",
    });
  }

  if (
    sourceBackend === "npm" &&
    !lockNames.has("package-lock.json") &&
    !lockNames.has("npm-shrinkwrap.json")
  ) {
    risks.push({
      code: "MISSING_NPM_LOCKFILE",
      severity: "blocker",
      category: "lockfile",
      message:
        "Missing package-lock.json or npm-shrinkwrap.json required for reproducible pnpm import.",
      evidence: "No npm lockfile detected",
      recommendation: "Generate or commit a valid package-lock.json before migrating.",
    });
  }

  if (hasExistingPnpmLock && sourceBackend === "npm") {
    risks.push({
      code: "EXISTING_PNPM_LOCKFILE",
      severity: "high",
      category: "lockfile",
      message: "Competing pnpm-lock.yaml already exists alongside npm lockfile.",
      evidence: "Both npm lockfile and pnpm-lock.yaml found",
      recommendation:
        "Resolve competing lockfiles manually; staging will not overwrite existing pnpm-lock.yaml blindly.",
    });
  }

  if (project.lockfilePaths.length > 1 && !hasExistingPnpmLock) {
    risks.push({
      code: "MULTIPLE_LOCKFILES",
      severity: "high",
      category: "lockfile",
      message: "Multiple competing lockfiles detected.",
      evidence: project.lockfilePaths.map((p) => path.basename(p)).join(", "),
      recommendation: "Confirm which lockfile is authoritative before migrating.",
    });
  }

  if (
    project.workspaceMembership.isWorkspaceMember &&
    !project.workspaceMembership.isWorkspaceRoot
  ) {
    risks.push({
      code: "WORKSPACE_MEMBER_ONLY",
      severity: "blocker",
      category: "workspace",
      message: "Nested workspace member cannot be migrated independently of its workspace root.",
      evidence: `Root: ${project.workspaceMembership.rootPath ?? "unknown"}`,
      recommendation: "Plan migration at the workspace root instead.",
    });
  }

  // Check .pnpmfile.cjs hooks
  if (await existsNonDir(path.join(project.path, ".pnpmfile.cjs"))) {
    risks.push({
      code: "PNPMFILE_HOOK_PRESENT",
      severity: "high",
      category: "security",
      message: "Project contains .pnpmfile.cjs package manager hooks.",
      evidence: ".pnpmfile.cjs",
      recommendation:
        "Orbit disables hooks (--ignore-pnpmfile) during untrusted staging; review hooks manually.",
    });
  }

  // Inspect .npmrc safely without emitting tokens
  let hasPrivateRegistryConfig = false;
  try {
    const npmrcPath = path.join(project.path, ".npmrc");
    if (await existsNonDir(npmrcPath)) {
      const text = await fs.readFile(npmrcPath, "utf8");
      if (/registry=|_authToken|@[^:\s]+:registry/i.test(text)) {
        hasPrivateRegistryConfig = true;
        risks.push({
          code: "PRIVATE_REGISTRY_CONFIG",
          severity: "high",
          category: "registry",
          message: "Project .npmrc configures custom/scoped registry or auth tokens.",
          evidence: ".npmrc (contents redacted for safety)",
          recommendation:
            "Verify registry connectivity and explicit authorization before staging or migration.",
        });
      }
      if (/shamefully-hoist|node-linker/i.test(text)) {
        risks.push({
          code: "CUSTOM_HOISTING_CONFIG",
          severity: "warning",
          category: "compatibility",
          message: "Project .npmrc specifies hoisting or node-linker settings.",
          evidence: ".npmrc",
          recommendation: "Preserve or review hoisting settings carefully after pnpm migration.",
        });
      }
    }
  } catch {
    // ignore unreadable .npmrc
  }

  // Dependency checks
  const allDeps = {
    ...(manifest?.dependencies ?? {}),
    ...(manifest?.devDependencies ?? {}),
    ...(manifest?.optionalDependencies ?? {}),
  };
  let hasNativeIndicators = false;
  let hasPostinstallScripts = false;
  let hasLocalFileDeps = false;
  let hasGitDeps = false;

  for (const [name, spec] of Object.entries(allDeps)) {
    if (NATIVE_PACKAGE_INDICATORS.has(name)) {
      hasNativeIndicators = true;
      risks.push({
        code: `NATIVE_DEP_${name.toUpperCase().replace(/[^A-Z0-9]/g, "_")}`,
        severity: "warning",
        category: "native",
        message: `Package "${name}" often includes native binaries or platform-specific optional deps.`,
        evidence: `${name}: ${spec}`,
        recommendation:
          "Review build-script approval and verify runtime execution after migration.",
      });
    }
    if (POSTINSTALL_SENSITIVE_PACKAGES.has(name)) {
      hasPostinstallScripts = true;
    }
    if (spec.startsWith("file:") || spec.startsWith("link:")) {
      hasLocalFileDeps = true;
      risks.push({
        code: "LOCAL_FILE_DEPENDENCY",
        severity: "high",
        category: "resolution",
        message: `Local path dependency "${name}" (${spec}) may resolve differently in isolated staging.`,
        evidence: `${name}: ${spec}`,
        recommendation: "Verify local relative paths exist and remain reachable outside staging.",
      });
    }
    if (
      spec.startsWith("git+") ||
      spec.startsWith("github:") ||
      spec.startsWith("git://") ||
      /\.git(?:#.*)?$/.test(spec)
    ) {
      hasGitDeps = true;
      risks.push({
        code: "GIT_DEPENDENCY",
        severity: "high",
        category: "resolution",
        message: `Git dependency "${name}" requires network/SSH access and may change commit resolution.`,
        evidence: `${name}: ${spec}`,
        recommendation: "Review resolved commit SHA in migration diff before applying.",
      });
    }
  }

  if (manifest?.scripts) {
    for (const hook of ["preinstall", "install", "postinstall", "prepare"]) {
      if (manifest.scripts[hook]) {
        hasPostinstallScripts = true;
        risks.push({
          code: `SCRIPT_${hook.toUpperCase()}`,
          severity: "warning",
          category: "scripts",
          message: `Manifest defines "${hook}" lifecycle script.`,
          evidence: `scripts.${hook}`,
          recommendation:
            "Orbit runs staged installs with --ignore-scripts; verify script need separately.",
        });
      }
    }
    if (
      Object.values(manifest.scripts).some((cmd) => /\bnpm\s+(run|ci|install|exec)\b/.test(cmd))
    ) {
      risks.push({
        code: "NPM_SCRIPT_REFERENCE",
        severity: "warning",
        category: "scripts",
        message: "Package scripts invoke `npm` directly.",
        evidence: "package.json scripts",
        recommendation: "Review scripts calling `npm run` or `npm ci` after migration.",
      });
    }
  }

  if (manifest?.raw && "overrides" in manifest.raw) {
    risks.push({
      code: "NPM_OVERRIDES_PRESENT",
      severity: "warning",
      category: "resolution",
      message:
        "package.json declares npm `overrides`, which pnpm maps differently (`pnpm.overrides` / workspace settings).",
      evidence: "package.json#overrides",
      recommendation: "Inspect dependency graph diff closely during staged migration.",
    });
  }

  // Framework-specific cautious warnings (no blanket compatibility guarantees)
  if (project.frameworks.includes("Next.js")) {
    risks.push({
      code: "FRAMEWORK_NEXTJS_CHECK",
      severity: "info",
      category: "framework",
      message:
        "Next.js projects generally work well with pnpm, but plugins or sharp/SWC optional deps must be verified.",
      evidence: "Next.js detected",
      recommendation: "Run staged diff check and verify build separately when trusted.",
    });
  }
  if (project.frameworks.includes("Electron") || project.frameworks.includes("Tauri")) {
    risks.push({
      code: "FRAMEWORK_DESKTOP_CHECK",
      severity: "warning",
      category: "framework",
      message: "Desktop/Electron packaging tools may assume hoisted node_modules layouts.",
      evidence: project.frameworks.join(", "),
      recommendation: "Verify bundler and packaging steps before finalizing migration.",
    });
  }

  // CI / Docker indicators
  let hasCiReferences = false;
  for (const rel of [
    "Dockerfile",
    "docker-compose.yml",
    "docker-compose.yaml",
    ".github/workflows",
  ]) {
    try {
      await fs.lstat(path.join(project.path, rel));
      hasCiReferences = true;
      risks.push({
        code: "DEPLOYMENT_PIPELINE_FOUND",
        severity: "info",
        category: "deployment",
        message: `Found "${rel}" which may reference npm ci or package-lock.json.`,
        evidence: rel,
        recommendation: "Update Dockerfile/CI workflows manually if you commit pnpm-lock.yaml.",
      });
    } catch {
      // absent
    }
  }

  const hasBlocker = risks.some((r) => r.severity === "blocker");
  const hasHigh = risks.some((r) => r.severity === "high");
  const hasWarning = risks.some((r) => r.severity === "warning");

  let compatibility: MigrationCompatibility;
  if (sourceBackend === "unknown" || sourceBackend === "bun") {
    compatibility = "UNSUPPORTED";
  } else if (hasBlocker) {
    compatibility =
      sourceBackend === "yarn-classic" || sourceBackend === "yarn-modern"
        ? "MANUAL_REVIEW_REQUIRED"
        : "BLOCKED";
  } else if (hasHigh) {
    compatibility = "MANUAL_REVIEW_REQUIRED";
  } else if (hasWarning) {
    compatibility = "SUPPORTED_WITH_WARNINGS";
  } else {
    compatibility = "SUPPORTED";
  }

  return {
    projectId: project.id,
    projectName: project.name,
    projectPath: project.path,
    sourceBackend,
    targetBackend: "pnpm",
    compatibility,
    risks,
    affectedWorkspaceMembers: affectedMembers,
    lockfilePaths: [...project.lockfilePaths],
    hasExistingPnpmLock,
    hasNativeIndicators,
    hasPostinstallScripts,
    hasPrivateRegistryConfig,
    hasLocalFileDeps,
    hasGitDeps,
    hasCiReferences,
  };
}
