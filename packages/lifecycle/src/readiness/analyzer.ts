import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { inspectProjectRestorationPrereqs, parsePackageManifestFile } from "@orbit/dependencies";
import type { OrbitIndexStore } from "@orbit/indexer";
import type { Project, RestorationReadinessReport, RestorationReadinessState } from "@orbit/types";

async function sha256FileOrNull(filePath: string): Promise<string | null> {
  try {
    const content = await fs.readFile(filePath);
    return crypto.createHash("sha256").update(content).digest("hex");
  } catch {
    return null;
  }
}

/**
 * Evaluates dependency restoration readiness without performing automatic network checks
 * or executing any project scripts.
 */
export async function evaluateRestorationReadiness(
  store: OrbitIndexStore,
  project: Project,
): Promise<RestorationReadinessReport> {
  const pkgJsonPath = path.join(project.path, "package.json");
  const parsed = await parsePackageManifestFile(pkgJsonPath);
  const manifestFingerprint = await sha256FileOrNull(pkgJsonPath);

  const lockHash = crypto.createHash("sha256");
  let hasAnyLockReadable = false;
  for (const lf of [...project.lockfilePaths].sort()) {
    const h = await sha256FileOrNull(lf);
    if (h) {
      hasAnyLockReadable = true;
      lockHash.update(h);
    }
  }
  const lockfileFingerprint = hasAnyLockReadable ? lockHash.digest("hex") : null;

  const quarantineEntries = store.phase3
    .listQuarantineEntries(project.id)
    .filter((q) => q.status === "QUARANTINED" && q.originalRelativePath === "node_modules");
  const activeQuarantine = quarantineEntries[0] ?? null;

  const prereqs = await inspectProjectRestorationPrereqs(project.path);

  const manifest = parsed.manifest;
  const allDeps = manifest
    ? {
        ...manifest.dependencies,
        ...manifest.devDependencies,
        ...manifest.optionalDependencies,
        ...manifest.peerDependencies,
      }
    : {};

  let hasWorkspaceLocalDeps = false;
  let hasGitDeps = false;
  for (const spec of Object.values(allDeps)) {
    if (spec.startsWith("workspace:") || spec.startsWith("file:") || spec.startsWith("link:")) {
      hasWorkspaceLocalDeps = true;
    }
    if (
      spec.startsWith("git+") ||
      spec.startsWith("git://") ||
      spec.startsWith("github:") ||
      /\.git(?:#.*)?$/.test(spec)
    ) {
      hasGitDeps = true;
    }
  }

  const scripts = manifest?.scripts ?? {};
  const hasLifecycleScripts = Boolean(
    scripts["postinstall"] || scripts["install"] || scripts["preinstall"] || scripts["prepare"],
  );
  const hasNativeModules = Object.keys(allDeps).some((name) =>
    /^(sharp|bcrypt|sqlite3|better-sqlite3|node-sass|esbuild|canvas|lightningcss)$/i.test(name),
  );

  const reasons: string[] = [];
  const limitations: string[] = [
    "Offline installability is never assumed solely from lockfiles or cache directory presence; private registries and network links require external access.",
  ];

  let readiness: RestorationReadinessState;

  if (!parsed.exists || !parsed.valid) {
    readiness = "BLOCKED";
    reasons.push("Missing or malformed package.json prevents reliable restoration.");
  } else if (project.packageManager === "unknown") {
    readiness = "UNSUPPORTED";
    reasons.push("Unable to identify package manager cleanly.");
  } else if (activeQuarantine) {
    if (hasGitDeps || hasNativeModules) {
      readiness = "QUARANTINE_AVAILABLE_WITH_WARNINGS";
      reasons.push(
        `Valid quarantine archive (${activeQuarantine.quarantineId}) exists, alongside git/native dependencies.`,
      );
    } else {
      readiness = "READY_FROM_QUARANTINE";
      reasons.push(
        `Valid same-volume quarantine archive (${activeQuarantine.quarantineId}) ready for atomic restoration.`,
      );
    }
  } else if (project.lockfilePaths.length === 0) {
    readiness = "RESTORATION_UNCERTAIN";
    reasons.push("No lockfile present; reinstalling later could shift dependency versions.");
  } else if (hasWorkspaceLocalDeps && project.workspaceMembership.isWorkspaceMember) {
    readiness = "MANUAL_REVIEW_REQUIRED";
    reasons.push("Workspace-protocol or local file dependencies depend on workspace root context.");
  } else if (prereqs.hasPmConfigFiles || hasGitDeps) {
    readiness = "EXTERNAL_ACCESS_REQUIRED";
    reasons.push(
      "Custom registry configuration (.npmrc/.yarnrc) or git dependencies likely require network/credentials on reinstall.",
    );
  } else {
    readiness = "LOCKFILE_REINSTALL_AVAILABLE";
    reasons.push(
      `Lockfile verified for ${project.packageManager}; locked reinstallation supported (subject to registry availability).`,
    );
  }

  return {
    projectId: project.id,
    projectPath: project.path,
    readiness,
    packageManager: project.packageManager,
    hasPackageManifest: parsed.exists && parsed.valid,
    hasValidLockfile: project.lockfilePaths.length > 0 && hasAnyLockReadable,
    lockfilePaths: [...project.lockfilePaths],
    manifestFingerprint,
    lockfileFingerprint,
    hasWorkspaceRoot: project.workspaceMembership.isWorkspaceRoot,
    hasWorkspaceLocalDeps,
    hasGitDeps,
    hasNativeModules,
    hasLifecycleScripts,
    hasPackageManagerConfig: prereqs.hasPmConfigFiles,
    quarantineEntryId: activeQuarantine?.quarantineId ?? null,
    reasons,
    limitations,
  };
}
