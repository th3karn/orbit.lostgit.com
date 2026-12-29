import fs from "node:fs/promises";
import path from "node:path";
import type {
  DependencyBackend,
  DependencyBackendCapabilities,
  PackageManagerCapabilities,
} from "@orbit/types";
import type { ParsedPackageManifest } from "../index.js";
import { probeBackendVersion } from "../execution/trusted-exec.js";

export function getBackendCapabilities(backend: DependencyBackend): DependencyBackendCapabilities {
  switch (backend) {
    case "pnpm":
      return {
        backend: "pnpm",
        supportsSharedStore: true,
        supportsFrozenInstall: true,
        supportsOfflineInstall: true,
        supportsScriptDisable: true,
        supportsIgnoreHooks: true,
        supportsLockfileImport: true,
        supportsStoreDiagnostics: true,
        supportsAddRemoveUpdate: true,
        supportsOutdatedAndWhy: true,
        supportsReadOnlyStore: true,
        notes: [
          "Primary Orbit shared dependency storage backend using content-addressable store.",
          "Supports --ignore-scripts, --ignore-pnpmfile, --offline, --frozen-lockfile, and --frozen-store.",
        ],
      };
    case "npm":
      return {
        backend: "npm",
        supportsSharedStore: false,
        supportsFrozenInstall: true,
        supportsOfflineInstall: true,
        supportsScriptDisable: true,
        supportsIgnoreHooks: false,
        supportsLockfileImport: false,
        supportsStoreDiagnostics: false,
        supportsAddRemoveUpdate: true,
        supportsOutdatedAndWhy: true,
        supportsReadOnlyStore: false,
        notes: [
          "Maintains independent project node_modules trees unless migrated to pnpm.",
          "Supports npm ci --ignore-scripts and npm ci --offline (cache-dependent).",
        ],
      };
    case "yarn-classic":
      return {
        backend: "yarn-classic",
        supportsSharedStore: false,
        supportsFrozenInstall: true,
        supportsOfflineInstall: true,
        supportsScriptDisable: true,
        supportsIgnoreHooks: false,
        supportsLockfileImport: false,
        supportsStoreDiagnostics: false,
        supportsAddRemoveUpdate: true,
        supportsOutdatedAndWhy: true,
        supportsReadOnlyStore: false,
        notes: ["Classic Yarn v1 detected; automatic migration to pnpm requires manual review."],
      };
    case "yarn-modern":
      return {
        backend: "yarn-modern",
        supportsSharedStore: false,
        supportsFrozenInstall: true,
        supportsOfflineInstall: false,
        supportsScriptDisable: true,
        supportsIgnoreHooks: false,
        supportsLockfileImport: false,
        supportsStoreDiagnostics: false,
        supportsAddRemoveUpdate: true,
        supportsOutdatedAndWhy: true,
        supportsReadOnlyStore: false,
        notes: [
          "Yarn Modern (Berry/PnP) uses YARN_ENABLE_SCRIPTS=0 and --immutable; migration requires manual review.",
        ],
      };
    case "bun":
      return {
        backend: "bun",
        supportsSharedStore: false,
        supportsFrozenInstall: true,
        supportsOfflineInstall: false,
        supportsScriptDisable: true,
        supportsIgnoreHooks: false,
        supportsLockfileImport: false,
        supportsStoreDiagnostics: false,
        supportsAddRemoveUpdate: true,
        supportsOutdatedAndWhy: false,
        supportsReadOnlyStore: false,
        notes: ["Bun support is read-only / restoration planning in Phase 04."],
      };
    default:
      return {
        backend: "unknown",
        supportsSharedStore: false,
        supportsFrozenInstall: false,
        supportsOfflineInstall: false,
        supportsScriptDisable: false,
        supportsIgnoreHooks: false,
        supportsLockfileImport: false,
        supportsStoreDiagnostics: false,
        supportsAddRemoveUpdate: false,
        supportsOutdatedAndWhy: false,
        supportsReadOnlyStore: false,
        notes: ["No recognized package manager lockfile or declaration found."],
      };
  }
}

export async function resolveProjectBackend(
  projectDir: string,
  manifest: ParsedPackageManifest | null,
  lockfilePaths: readonly string[],
): Promise<DependencyBackend> {
  const basenames = new Set(lockfilePaths.map((p) => path.basename(p).toLowerCase()));
  if (basenames.has("pnpm-lock.yaml") || manifest?.packageManager?.startsWith("pnpm@")) {
    return "pnpm";
  }
  if (
    basenames.has("package-lock.json") ||
    basenames.has("npm-shrinkwrap.json") ||
    manifest?.packageManager?.startsWith("npm@")
  ) {
    return "npm";
  }
  if (
    basenames.has("bun.lock") ||
    basenames.has("bun.lockb") ||
    manifest?.packageManager?.startsWith("bun@")
  ) {
    return "bun";
  }
  if (basenames.has("yarn.lock") || manifest?.packageManager?.startsWith("yarn@")) {
    if (manifest?.packageManager && /^yarn@[2-9]/.test(manifest.packageManager)) {
      return "yarn-modern";
    }
    try {
      const st = await fs.lstat(path.join(projectDir, ".yarnrc.yml"));
      if (st.isFile()) return "yarn-modern";
    } catch {
      // ignore
    }
    try {
      const head = (await fs.readFile(path.join(projectDir, "yarn.lock"), "utf8")).slice(0, 512);
      if (head.includes("__metadata:")) return "yarn-modern";
    } catch {
      // ignore
    }
    return "yarn-classic";
  }
  return "unknown";
}

export async function inspectBackendCapabilities(
  backend: DependencyBackend,
  cwd = process.cwd(),
): Promise<PackageManagerCapabilities> {
  const [capabilities, versionInfo] = await Promise.all([
    Promise.resolve(getBackendCapabilities(backend)),
    probeBackendVersion(backend, cwd),
  ]);
  return { backend, capabilities, versionInfo };
}

const VALID_PKG_SPEC_RE = /^(?:@[a-z0-9._-]+\/)?[a-z0-9._-]+(?:@[a-z0-9*^~>=<.|+_:-]+)?$/i;

/**
 * Validates untrusted package names/specs strictly to prevent option injection (`-x`),
 * control characters, or shell metacharacters.
 */
export function validatePackageSpec(spec: string): {
  valid: boolean;
  sanitized: string;
  reason: string | null;
} {
  const trimmed = spec.trim();
  if (!trimmed) {
    return { valid: false, sanitized: "", reason: "Package specification cannot be empty." };
  }
  if (trimmed.startsWith("-")) {
    return {
      valid: false,
      sanitized: "",
      reason: `Package specification "${trimmed}" cannot start with '-' (option injection refused).`,
    };
  }
  if (/[;&|`$<>\\\r\n\0\t\s]/.test(trimmed)) {
    return {
      valid: false,
      sanitized: "",
      reason: `Package specification "${trimmed}" contains disallowed characters.`,
    };
  }
  if (!VALID_PKG_SPEC_RE.test(trimmed)) {
    return {
      valid: false,
      sanitized: "",
      reason: `Package specification "${trimmed}" does not match a valid npm package specifier.`,
    };
  }
  return { valid: true, sanitized: trimmed, reason: null };
}

export type PackageOperationKind = "add" | "remove" | "update" | "outdated" | "why";

export function buildPackageManagerOperationArgs(params: {
  backend: DependencyBackend;
  operation: PackageOperationKind;
  packageSpec?: string | undefined;
  dev?: boolean | undefined;
  optional?: boolean | undefined;
  disableScripts?: boolean | undefined;
  storeDir?: string | undefined;
}): { supported: boolean; args: string[]; warnings: string[] } {
  const warnings: string[] = [];
  const { backend, operation, packageSpec } = params;
  const caps = getBackendCapabilities(backend);

  if (
    (operation === "add" || operation === "remove" || operation === "update") &&
    !caps.supportsAddRemoveUpdate
  ) {
    return {
      supported: false,
      args: [],
      warnings: [`Operation "${operation}" is unsupported for backend "${backend}".`],
    };
  }
  if ((operation === "outdated" || operation === "why") && !caps.supportsOutdatedAndWhy) {
    return {
      supported: false,
      args: [],
      warnings: [`Operation "${operation}" is unsupported for backend "${backend}".`],
    };
  }

  let validSpec: string | null = null;
  if (operation !== "outdated" && packageSpec !== undefined) {
    const check = validatePackageSpec(packageSpec);
    if (!check.valid) {
      return { supported: false, args: [], warnings: [check.reason ?? "Invalid package spec."] };
    }
    validSpec = check.sanitized;
  }

  if (backend === "pnpm") {
    const args: string[] = [];
    if (operation === "add" && validSpec) {
      args.push("add");
      if (params.dev) args.push("-D");
      if (params.optional) args.push("-O");
      if (params.disableScripts !== false) args.push("--ignore-scripts");
      args.push("--ignore-pnpmfile");
      if (params.storeDir) args.push("--store-dir", params.storeDir);
      args.push(validSpec);
      return { supported: true, args, warnings };
    }
    if (operation === "remove" && validSpec) {
      args.push("remove", "--ignore-pnpmfile", validSpec);
      return { supported: true, args, warnings };
    }
    if (operation === "update") {
      args.push("update", "--ignore-pnpmfile");
      if (params.disableScripts !== false) args.push("--ignore-scripts");
      if (validSpec) args.push(validSpec);
      return { supported: true, args, warnings };
    }
    if (operation === "outdated") {
      args.push("outdated", "--format", "json");
      return { supported: true, args, warnings };
    }
    if (operation === "why" && validSpec) {
      args.push("why", "--json", validSpec);
      return { supported: true, args, warnings };
    }
  }

  if (backend === "npm") {
    if (operation === "add" && validSpec) {
      const args = ["install", "--no-audit", "--no-fund"];
      if (params.dev) args.push("--save-dev");
      if (params.optional) args.push("--save-optional");
      if (params.disableScripts !== false) args.push("--ignore-scripts");
      args.push(validSpec);
      return { supported: true, args, warnings };
    }
    if (operation === "remove" && validSpec) {
      return { supported: true, args: ["uninstall", validSpec], warnings };
    }
    if (operation === "update") {
      const args = ["update", "--no-audit", "--no-fund"];
      if (params.disableScripts !== false) args.push("--ignore-scripts");
      if (validSpec) args.push(validSpec);
      return { supported: true, args, warnings };
    }
    if (operation === "outdated") {
      return { supported: true, args: ["outdated", "--json"], warnings };
    }
    if (operation === "why" && validSpec) {
      return { supported: true, args: ["explain", "--json", validSpec], warnings };
    }
  }

  warnings.push(
    `Backend "${backend}" does not have a live verified "${operation}" adapter in this environment.`,
  );
  return { supported: false, args: [], warnings };
}
