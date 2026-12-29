import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  PROTECTED_DATABASE_EXTENSIONS,
  PROTECTED_PROJECT_DIR_NAMES,
  PROTECTED_PROJECT_FILES,
  SENSITIVE_FILENAME_PATTERNS,
  normalizePathKey,
} from "@orbit/config";
import { resolveOrbitAppDataDir, resolveOrbitQuarantineDir } from "@orbit/config/node";
import type { OrbitIndexStore } from "@orbit/indexer";
import type { ProjectProtectionRecord, ProtectionScope } from "@orbit/types";
import { OrbitError } from "@orbit/types";

export interface PathSafetyAssessment {
  allowedForCandidateEvaluation: boolean;
  protected: boolean;
  reason: string | null;
}

const POSIX_CRITICAL_ROOTS = new Set([
  "/",
  "/bin",
  "/boot",
  "/dev",
  "/etc",
  "/home",
  "/lib",
  "/lib64",
  "/opt",
  "/proc",
  "/root",
  "/sbin",
  "/sys",
  "/system",
  "/usr",
  "/var",
  "/applications",
  "/library",
  "/users",
]);

/**
 * Checks whether a path resolves to an OS, drive, home, Orbit AppData, or quarantine root.
 * Cannot be overridden by any `--force` flag.
 */
export function isCriticalSystemOrUserRoot(targetPath: string): string | null {
  const resolved = path.resolve(targetPath);
  const norm = normalizePathKey(resolved);

  // Filesystem / drive roots (e.g. "/", "C:\", "\\server\share")
  if (resolved === path.parse(resolved).root) {
    return "Filesystem or drive root is strictly protected against cleanup.";
  }

  const homeNorm = normalizePathKey(path.resolve(os.homedir()));
  if (norm === homeNorm) {
    return "User home directory cannot be selected as a cleanup target.";
  }

  const appDataNorm = normalizePathKey(resolveOrbitAppDataDir());
  const quarantineNorm = normalizePathKey(resolveOrbitQuarantineDir());
  if (norm === appDataNorm || norm.startsWith(`${appDataNorm}${path.sep === "\\" ? "\\" : "/"}`)) {
    return "Orbit application data directory cannot be targeted by cleanup.";
  }
  if (
    norm === quarantineNorm ||
    norm.startsWith(`${quarantineNorm}${path.sep === "\\" ? "\\" : "/"}`)
  ) {
    return "Orbit quarantine storage cannot be cleaned through generic project cleanup; use recovery commands.";
  }

  if (process.platform === "win32") {
    const winRoot = path.resolve(process.env.SystemRoot ?? "C:\\Windows");
    const progFiles = path.resolve(process.env.ProgramFiles ?? "C:\\Program Files");
    const progFiles86 = path.resolve(process.env["ProgramFiles(x86)"] ?? "C:\\Program Files (x86)");
    for (const sysDir of [winRoot, progFiles, progFiles86]) {
      const sysNorm = normalizePathKey(sysDir);
      if (norm === sysNorm || norm.startsWith(`${sysNorm}\\`)) {
        return `Operating system directory (${sysDir}) is strictly protected.`;
      }
    }
  } else {
    if (POSIX_CRITICAL_ROOTS.has(norm.toLowerCase())) {
      return `System directory (${resolved}) is strictly protected.`;
    }
  }

  return null;
}

/**
 * Context-aware project path protection evaluator. Never mistakes installed package code inside
 * `node_modules/<pkg>/src` for project source, while strictly protecting project-owned source,
 * manifests, lockfiles, credentials, databases, and explicit user-protected entries.
 */
export function assessProjectPathProtection(params: {
  projectId?: string | undefined;
  projectRootPath: string;
  canonicalProjectRootPath?: string | undefined;
  relativePath: string;
  targetPath: string;
  protections: readonly ProjectProtectionRecord[];
  policyProtectedPaths?: readonly string[] | undefined;
}): PathSafetyAssessment {
  const sysReason = isCriticalSystemOrUserRoot(params.targetPath);
  if (sysReason) {
    return { allowedForCandidateEvaluation: false, protected: true, reason: sysReason };
  }

  const rootNorm = normalizePathKey(path.resolve(params.projectRootPath));
  const canonRootNorm = params.canonicalProjectRootPath
    ? normalizePathKey(path.resolve(params.canonicalProjectRootPath))
    : rootNorm;
  const targetNorm = normalizePathKey(path.resolve(params.targetPath));
  if (targetNorm === rootNorm || targetNorm === canonRootNorm) {
    return {
      allowedForCandidateEvaluation: false,
      protected: true,
      reason: "Selected project root directory itself cannot be removed by cleanup.",
    };
  }

  // Must stay strictly lexically contained under project root first
  const sep = rootNorm.includes("\\") ? "\\" : "/";
  if (!targetNorm.startsWith(`${rootNorm}${sep}`)) {
    return {
      allowedForCandidateEvaluation: false,
      protected: true,
      reason: "Target escapes project root boundary.",
    };
  }

  const relPosix = params.relativePath.replace(/\\/g, "/").replace(/^\/+/, "");
  const segments = relPosix.split("/").filter(Boolean);
  const firstSegment = segments[0] ?? "";
  const baseName = segments[segments.length - 1] ?? "";

  // Distinguish project-owned paths from inside verified generated directories (`node_modules/<pkg>/src`)
  const isInsideNodeModules = firstSegment === "node_modules" && segments.length > 1;
  if (!isInsideNodeModules) {
    if (
      PROTECTED_PROJECT_DIR_NAMES.has(firstSegment) ||
      PROTECTED_PROJECT_DIR_NAMES.has(baseName)
    ) {
      return {
        allowedForCandidateEvaluation: false,
        protected: true,
        reason: `Project-owned directory "${relPosix}" is protected.`,
      };
    }
    if (PROTECTED_PROJECT_FILES.has(baseName) || PROTECTED_PROJECT_FILES.has(relPosix)) {
      return {
        allowedForCandidateEvaluation: false,
        protected: true,
        reason: `Manifest, lockfile, or config file "${relPosix}" is strictly protected.`,
      };
    }
    if (SENSITIVE_FILENAME_PATTERNS.some((re) => re.test(baseName))) {
      return {
        allowedForCandidateEvaluation: false,
        protected: true,
        reason: `Sensitive credential or environment file "${relPosix}" is strictly protected.`,
      };
    }
    if (PROTECTED_DATABASE_EXTENSIONS.some((re) => re.test(baseName))) {
      return {
        allowedForCandidateEvaluation: false,
        protected: true,
        reason: `Database or certificate artifact "${relPosix}" is protected.`,
      };
    }
  }

  // Explicit user project protections in SQLite
  const matchesProjectRoot = (rulePathNorm: string): boolean =>
    rulePathNorm === rootNorm ||
    rulePathNorm === canonRootNorm ||
    rootNorm.startsWith(`${rulePathNorm}${sep}`) ||
    canonRootNorm.startsWith(`${rulePathNorm}${sep}`);

  for (const rule of params.protections) {
    const ruleCanonNorm = normalizePathKey(rule.canonicalPath);
    const ruleTargetNorm = normalizePathKey(rule.targetPath);
    const sameProjectId = Boolean(
      params.projectId && rule.projectId && rule.projectId === params.projectId,
    );
    const sameProjectScope =
      sameProjectId || matchesProjectRoot(ruleCanonNorm) || matchesProjectRoot(ruleTargetNorm);

    if (rule.scope === "full-project" && sameProjectScope) {
      return {
        allowedForCandidateEvaluation: false,
        protected: true,
        reason: `Project is explicitly protected (${rule.reason}).`,
      };
    }
    if (
      rule.scope === "dependencies" &&
      (sameProjectId ||
        ruleCanonNorm === rootNorm ||
        ruleCanonNorm === canonRootNorm ||
        ruleTargetNorm === rootNorm ||
        ruleTargetNorm === canonRootNorm) &&
      firstSegment === "node_modules"
    ) {
      return {
        allowedForCandidateEvaluation: false,
        protected: true,
        reason: `Project dependencies are protected (${rule.reason}).`,
      };
    }
    if (
      rule.scope === "build-artifacts" &&
      (sameProjectId ||
        ruleCanonNorm === rootNorm ||
        ruleCanonNorm === canonRootNorm ||
        ruleTargetNorm === rootNorm ||
        ruleTargetNorm === canonRootNorm) &&
      (firstSegment === "dist" || firstSegment === "build" || firstSegment === "out")
    ) {
      return {
        allowedForCandidateEvaluation: false,
        protected: true,
        reason: `Build artifacts are protected (${rule.reason}).`,
      };
    }
    if (
      rule.scope === "directory" &&
      (targetNorm === ruleCanonNorm ||
        targetNorm.startsWith(`${ruleCanonNorm}${sep}`) ||
        targetNorm === ruleTargetNorm ||
        targetNorm.startsWith(`${ruleTargetNorm}${sep}`))
    ) {
      return {
        allowedForCandidateEvaluation: false,
        protected: true,
        reason: `Directory is explicitly protected (${rule.reason}).`,
      };
    }
  }

  if (params.policyProtectedPaths) {
    for (const pPath of params.policyProtectedPaths) {
      const pNorm = normalizePathKey(path.resolve(params.projectRootPath, pPath));
      if (targetNorm === pNorm || targetNorm.startsWith(`${pNorm}${sep}`)) {
        return {
          allowedForCandidateEvaluation: false,
          protected: true,
          reason: `Protected by maintenance policy entry "${pPath}".`,
        };
      }
    }
  }

  return { allowedForCandidateEvaluation: true, protected: false, reason: null };
}

export async function protectProjectOrPath(
  store: OrbitIndexStore,
  params: {
    targetPath: string;
    scope?: ProtectionScope | undefined;
    projectId?: string | null | undefined;
    reason?: string | undefined;
    createdBy?: string | undefined;
  },
): Promise<ProjectProtectionRecord> {
  const resolved = path.resolve(params.targetPath);
  let canonicalPath = resolved;
  try {
    canonicalPath = await fs.realpath(resolved);
  } catch (err) {
    throw new OrbitError({
      code:
        (err as NodeJS.ErrnoException).code === "ENOENT" ? "PATH_NOT_FOUND" : "FILESYSTEM_ERROR",
      message: `Cannot protect inaccessible path "${resolved}": ${(err as Error).message}`,
      operation: "protect",
    });
  }

  const scope = params.scope ?? "full-project";
  const record: ProjectProtectionRecord = {
    protectionId: `prot_${crypto.createHash("sha256").update(`${canonicalPath}:${scope}`).digest("hex").slice(0, 12)}`,
    projectId: params.projectId ?? null,
    targetPath: resolved,
    canonicalPath,
    scope,
    relativeTarget: null,
    reason: params.reason?.trim() || "Protected by user",
    createdAt: new Date().toISOString(),
    createdBy: params.createdBy ?? "cli",
  };
  store.phase3.upsertProtection(record);
  await store.flush();
  return record;
}

export async function unprotectProjectOrPath(
  store: OrbitIndexStore,
  targetPath: string,
): Promise<{ removedCount: number; canonicalPath: string }> {
  const resolved = path.resolve(targetPath);
  const canonicalPath = await fs.realpath(resolved).catch(() => resolved);
  const removedCount = store.phase3.removeProtectionByPath(canonicalPath);
  await store.flush();
  return { removedCount, canonicalPath };
}
