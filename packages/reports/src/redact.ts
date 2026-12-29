import crypto from "node:crypto";
import os from "node:os";
import path from "node:path";
import type { OrbitAnalysisBundle } from "@orbit/types";

function toForwardSlash(input: string): string {
  return input.replace(/\\/g, "/");
}

function stripTrailingSlash(p: string): string {
  return p.length > 1 && p.endsWith("/") ? p.slice(0, -1) : p;
}

function normalizeForPrefixMatch(p: string): string {
  // Keep POSIX-style paths intact across platforms (avoid path.resolve adding Windows drive letters to `/Users/...`).
  const isPosixAbs = p.startsWith("/");
  const isWinAbs = /^[A-Za-z]:[/\\]/.test(p);
  const resolved = isPosixAbs || isWinAbs ? p : path.resolve(p);
  return stripTrailingSlash(toForwardSlash(resolved));
}

/**
 * Redacts local usernames, home directories, and absolute root paths for shareable reports.
 */
export function redactFilePath(
  inputPath: string,
  rootPath: string,
  homeDir = os.homedir(),
): string {
  const normInput = stripTrailingSlash(toForwardSlash(inputPath));
  const normRoot = normalizeForPrefixMatch(rootPath);
  const normHome = normalizeForPrefixMatch(homeDir);

  const cmpInput = process.platform === "win32" ? normInput.toLowerCase() : normInput;
  const cmpRoot = process.platform === "win32" ? normRoot.toLowerCase() : normRoot;
  const cmpHome = process.platform === "win32" ? normHome.toLowerCase() : normHome;

  if (cmpInput === cmpRoot) {
    return "<root>";
  }
  if (normRoot.length > 0 && cmpInput.startsWith(`${cmpRoot}/`)) {
    return `<root>${normInput.slice(normRoot.length)}`;
  }
  if (cmpInput === cmpHome) {
    return "<home>";
  }
  if (normHome.length > 0 && cmpInput.startsWith(`${cmpHome}/`)) {
    return `<home>${normInput.slice(normHome.length)}`;
  }

  const hash = crypto.createHash("sha256").update(normInput).digest("hex").slice(0, 8);
  const base = path.posix.basename(normInput) || "path";
  return `<ext:${hash}>/${base}`;
}

export function redactAnalysisBundle(
  bundle: OrbitAnalysisBundle,
  homeDir = os.homedir(),
): OrbitAnalysisBundle {
  const r = (p: string): string => redactFilePath(p, bundle.rootPath, homeDir);
  const clone = structuredClone(bundle);

  clone.redactedPaths = true;
  clone.rootPath = "<root>";
  clone.storageReport.rootPath = "<root>";

  for (const proj of clone.projects) {
    proj.path = r(proj.path);
    if (proj.canonicalPath) proj.canonicalPath = r(proj.canonicalPath);
    if (proj.displayPath) proj.displayPath = r(proj.displayPath);
    proj.lockfilePaths = proj.lockfilePaths.map(r);
    if (proj.workspaceMembership.rootPath) {
      proj.workspaceMembership.rootPath = r(proj.workspaceMembership.rootPath);
    }
    for (const dir of proj.directories) {
      dir.path = r(dir.path);
    }
  }

  for (const group of clone.duplicates.groups) {
    for (const member of group.members) {
      member.path = r(member.path);
    }
  }

  for (const group of clone.packages.duplicateVersionGroups) {
    for (const inst of group.instances) {
      inst.location = r(inst.location);
      if (inst.manifestPath) inst.manifestPath = r(inst.manifestPath);
    }
  }

  for (const unsupported of clone.packages.unsupportedLayouts) {
    unsupported.path = r(unsupported.path);
  }

  for (const store of clone.stores) {
    store.path = r(store.path);
  }

  for (const rec of clone.recommendations) {
    rec.affectedPaths = rec.affectedPaths.map((p) => (p ? r(p) : p));
  }

  for (const snap of clone.history) {
    snap.rootPath = r(snap.rootPath);
  }

  for (const diag of clone.diagnostics) {
    if (diag.path) diag.path = r(diag.path);
  }

  return clone;
}
