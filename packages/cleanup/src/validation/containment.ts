import fs from "node:fs/promises";
import path from "node:path";
import { normalizePathKey } from "@orbit/config";
import { isCriticalSystemOrUserRoot } from "@orbit/policies";
import { readFilesystemIdentity } from "@orbit/storage";

export interface ContainmentCheckResult {
  valid: boolean;
  reason: string | null;
  canonicalRoot: string | null;
  resolvedTarget: string | null;
  rootIdentity: string | null;
  targetIdentity: string | null;
  volumeId: string | null;
}

/**
 * Enforces defense-in-depth filesystem containment before planning or mutating a candidate:
 * - rejects critical system/user/Orbit roots, `..` traversal, NUL bytes, and cross-volume swaps
 * - verifies every ancestor component from root -> target without following symlinks/junctions
 * - revalidates live root and candidate `(volumeId, fileId)` identities against planned snapshots
 */
export async function validateCandidateContainment(params: {
  projectRootPath: string;
  relativePath: string;
  expectedRootIdentity?: string | null | undefined;
  expectedCandidateIdentity?: string | null | undefined;
}): Promise<ContainmentCheckResult> {
  const { projectRootPath, relativePath } = params;
  if (!relativePath || relativePath.includes("\0") || path.isAbsolute(relativePath)) {
    return {
      valid: false,
      reason: `Candidate relative path "${relativePath}" is invalid or absolute.`,
      canonicalRoot: null,
      resolvedTarget: null,
      rootIdentity: null,
      targetIdentity: null,
      volumeId: null,
    };
  }

  const parts = relativePath.split(/[\\/]+/).filter(Boolean);
  if (parts.length === 0 || parts.some((p) => p === "." || p === "..")) {
    return {
      valid: false,
      reason: `Candidate path "${relativePath}" attempts path traversal outside project root.`,
      canonicalRoot: null,
      resolvedTarget: null,
      rootIdentity: null,
      targetIdentity: null,
      volumeId: null,
    };
  }

  const sysRootErr = isCriticalSystemOrUserRoot(projectRootPath);
  if (sysRootErr) {
    return {
      valid: false,
      reason: sysRootErr,
      canonicalRoot: null,
      resolvedTarget: null,
      rootIdentity: null,
      targetIdentity: null,
      volumeId: null,
    };
  }

  const rootStat = await readFilesystemIdentity(projectRootPath);
  if (!rootStat.exists || rootStat.isSymlink || !rootStat.isDirectory) {
    return {
      valid: false,
      reason: `Project root is missing, non-directory, or a symbolic link: ${projectRootPath}`,
      canonicalRoot: null,
      resolvedTarget: null,
      rootIdentity: rootStat.identityKey,
      targetIdentity: null,
      volumeId: rootStat.volumeId,
    };
  }

  if (
    params.expectedRootIdentity &&
    rootStat.identityKey &&
    rootStat.identityKey !== params.expectedRootIdentity
  ) {
    return {
      valid: false,
      reason: `Project root identity changed (${params.expectedRootIdentity} -> ${rootStat.identityKey}).`,
      canonicalRoot: null,
      resolvedTarget: null,
      rootIdentity: rootStat.identityKey,
      targetIdentity: null,
      volumeId: rootStat.volumeId,
    };
  }

  let canonicalRoot: string;
  try {
    canonicalRoot = await fs.realpath(projectRootPath);
  } catch (err) {
    return {
      valid: false,
      reason: `Unable to canonicalize project root: ${(err as Error).message}`,
      canonicalRoot: null,
      resolvedTarget: null,
      rootIdentity: rootStat.identityKey,
      targetIdentity: null,
      volumeId: rootStat.volumeId,
    };
  }

  const resolvedTarget = path.resolve(canonicalRoot, ...parts);
  const rootNorm = normalizePathKey(canonicalRoot);
  const targetNorm = normalizePathKey(resolvedTarget);
  const sep = rootNorm.includes("\\") ? "\\" : "/";
  if (!targetNorm.startsWith(`${rootNorm}${sep}`)) {
    return {
      valid: false,
      reason: `Target escaped canonical root boundary: ${resolvedTarget}`,
      canonicalRoot,
      resolvedTarget,
      rootIdentity: rootStat.identityKey,
      targetIdentity: null,
      volumeId: rootStat.volumeId,
    };
  }

  const candSysErr = isCriticalSystemOrUserRoot(resolvedTarget);
  if (candSysErr) {
    return {
      valid: false,
      reason: candSysErr,
      canonicalRoot,
      resolvedTarget,
      rootIdentity: rootStat.identityKey,
      targetIdentity: null,
      volumeId: rootStat.volumeId,
    };
  }

  // Walk every segment from canonicalRoot -> resolvedTarget via lstat (refusing symlink/junction traversal)
  let walk = canonicalRoot;
  let finalIdentity = rootStat;
  for (const segment of parts) {
    walk = path.join(walk, segment);
    const segStat = await readFilesystemIdentity(walk);
    if (!segStat.exists) {
      return {
        valid: false,
        reason: `Candidate path segment missing on disk: ${walk}`,
        canonicalRoot,
        resolvedTarget,
        rootIdentity: rootStat.identityKey,
        targetIdentity: null,
        volumeId: rootStat.volumeId,
      };
    }
    if (segStat.isSymlink) {
      return {
        valid: false,
        reason: `Refusing cleanup across symbolic link or Windows junction: ${walk}`,
        canonicalRoot,
        resolvedTarget,
        rootIdentity: rootStat.identityKey,
        targetIdentity: segStat.identityKey,
        volumeId: segStat.volumeId,
      };
    }
    finalIdentity = segStat;
  }

  if (!finalIdentity.isDirectory) {
    return {
      valid: false,
      reason: `Candidate target is not a directory: ${resolvedTarget}`,
      canonicalRoot,
      resolvedTarget,
      rootIdentity: rootStat.identityKey,
      targetIdentity: finalIdentity.identityKey,
      volumeId: finalIdentity.volumeId,
    };
  }

  if (rootStat.volumeId && finalIdentity.volumeId && rootStat.volumeId !== finalIdentity.volumeId) {
    return {
      valid: false,
      reason: `Candidate crosses filesystem mount boundary (root volume ${rootStat.volumeId} vs target volume ${finalIdentity.volumeId}).`,
      canonicalRoot,
      resolvedTarget,
      rootIdentity: rootStat.identityKey,
      targetIdentity: finalIdentity.identityKey,
      volumeId: finalIdentity.volumeId,
    };
  }

  if (
    params.expectedCandidateIdentity &&
    finalIdentity.identityKey &&
    finalIdentity.identityKey !== params.expectedCandidateIdentity
  ) {
    return {
      valid: false,
      reason: `Candidate directory was replaced or modified after planning (${params.expectedCandidateIdentity} -> ${finalIdentity.identityKey}).`,
      canonicalRoot,
      resolvedTarget,
      rootIdentity: rootStat.identityKey,
      targetIdentity: finalIdentity.identityKey,
      volumeId: finalIdentity.volumeId,
    };
  }

  return {
    valid: true,
    reason: null,
    canonicalRoot,
    resolvedTarget,
    rootIdentity: rootStat.identityKey,
    targetIdentity: finalIdentity.identityKey,
    volumeId: finalIdentity.volumeId,
  };
}
