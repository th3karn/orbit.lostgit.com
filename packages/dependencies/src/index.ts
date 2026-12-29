import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { LOCKFILE_NAMES, MAX_MANIFEST_BYTES } from "@orbit/config";
import type { Dependency, DependencyVersion, OrbitErrorCode, PackageManager } from "@orbit/types";

const execFileAsync = promisify(execFile);

export interface ParsedPackageManifest {
  name: string | null;
  version: string | null;
  private: boolean | null;
  packageManager: string | null;
  enginesNode: string | null;
  workspaces: string[];
  dependencies: Record<string, string>;
  devDependencies: Record<string, string>;
  peerDependencies: Record<string, string>;
  optionalDependencies: Record<string, string>;
  scripts: Record<string, string>;
  raw: Record<string, unknown>;
}

export interface ManifestParseResult {
  exists: boolean;
  valid: boolean;
  manifest: ParsedPackageManifest | null;
  error: string | null;
  errorCode?: OrbitErrorCode | undefined;
  lastModifiedAt: string | null;
}

export interface DependencyCountSummary {
  dependencyCount: number;
  devDependencyCount: number;
  peerDependencyCount: number;
  optionalDependencyCount: number;
  dependencies: Dependency[];
}

export interface WorkspaceDetectionResult {
  isWorkspaceRoot: boolean;
  patterns: string[];
  source: "pnpm-workspace.yaml" | "package.json" | null;
}

export interface PackageManagerDetection {
  manager: PackageManager;
  lockfiles: string[];
  declaredPackageManager: string | null;
  conflicts: string[];
  suggestedInstallCommands: string[];
}

export interface ExecutableCheckResult {
  available: boolean;
  version: string | null;
  executablePath: string | null;
  error: string | null;
}

export interface PackageManagerAdapter {
  readonly id: Exclude<PackageManager, "unknown">;
  readonly lockfileNames: readonly string[];
  detect(projectDir: string, manifest: ParsedPackageManifest | null): Promise<boolean>;
  detectVersion(): Promise<ExecutableCheckResult>;
  detectLockfiles(projectDir: string): Promise<string[]>;
  parseManifest(packageJsonPath: string): Promise<ManifestParseResult>;
  countDependencies(manifest: ParsedPackageManifest): DependencyCountSummary;
  identifyWorkspaces(
    projectDir: string,
    manifest: ParsedPackageManifest | null,
  ): Promise<WorkspaceDetectionResult>;
  suggestInstallCommands(hasLockfile: boolean): string[];
  findConflicts(
    detectedLockfiles: readonly string[],
    manifest: ParsedPackageManifest | null,
  ): string[];
}

export interface DependencyOperationRequest {
  projectPath: string;
  packageManager: PackageManager;
  dryRun?: boolean;
}

export interface DependencyOperationResult {
  executed: false;
  supportedInCurrentPhase: false;
  reason: string;
}

/**
 * Planned write/mutation operations for Phases 2-4 (intentionally unimplemented in Phase 1).
 */
export interface DependencyLifecycleOperations {
  install(request: DependencyOperationRequest): Promise<DependencyOperationResult>;
  restore(request: DependencyOperationRequest): Promise<DependencyOperationResult>;
  migrate(
    request: DependencyOperationRequest & { target: "pnpm" },
  ): Promise<DependencyOperationResult>;
  verify(request: DependencyOperationRequest): Promise<DependencyOperationResult>;
  prune(request: DependencyOperationRequest): Promise<DependencyOperationResult>;
  deduplicate(request: DependencyOperationRequest): Promise<DependencyOperationResult>;
  offlineInstall(request: DependencyOperationRequest): Promise<DependencyOperationResult>;
}

function toStringRecord(input: unknown): Record<string, string> {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return {};
  }
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(input)) {
    if (typeof value === "string") {
      result[key] = value;
    }
  }
  return result;
}

function parseWorkspacesField(input: unknown): string[] {
  if (Array.isArray(input)) {
    return input.filter(
      (item): item is string => typeof item === "string" && item.trim().length > 0,
    );
  }
  if (input && typeof input === "object" && "packages" in input) {
    const packagesField = (input as { packages?: unknown }).packages;
    if (Array.isArray(packagesField)) {
      return packagesField.filter(
        (item): item is string => typeof item === "string" && item.trim().length > 0,
      );
    }
  }
  return [];
}

function parseDependencyVersion(raw: string): DependencyVersion {
  const trimmed = raw.trim();
  const isWorkspaceProtocol = trimmed.startsWith("workspace:");
  const isLocalPath =
    trimmed.startsWith("file:") ||
    trimmed.startsWith("link:") ||
    trimmed.startsWith("./") ||
    trimmed.startsWith("../");
  const isGitDependency =
    trimmed.startsWith("git+") ||
    trimmed.startsWith("git://") ||
    trimmed.startsWith("github:") ||
    trimmed.startsWith("gitlab:") ||
    trimmed.startsWith("bitbucket:") ||
    /\.git(?:#.*)?$/.test(trimmed);
  const isAlias = trimmed.startsWith("npm:");
  const exactMatch = /^[0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.test(
    trimmed,
  );
  const kind: DependencyVersion["kind"] = isWorkspaceProtocol
    ? "workspace"
    : isLocalPath
      ? "local"
      : isGitDependency
        ? "git"
        : isAlias
          ? "alias"
          : exactMatch
            ? "exact"
            : /^[~^<>=*\dxX| ]/.test(trimmed)
              ? "semver"
              : "tag";

  return {
    raw: trimmed,
    exact: exactMatch ? trimmed : null,
    kind,
    isWorkspaceProtocol,
    isLocalPath,
    isGitDependency,
    isAlias,
  };
}

export async function parsePackageManifestFile(
  packageJsonPath: string,
): Promise<ManifestParseResult> {
  let statMtime: string | null = null;
  try {
    const stat = await fs.lstat(packageJsonPath);
    if (stat.isSymbolicLink()) {
      return {
        exists: true,
        valid: false,
        manifest: null,
        error: "Skipped symlinked package.json",
        errorCode: "INVALID_MANIFEST",
        lastModifiedAt: stat.mtime.toISOString(),
      };
    }
    if (stat.size > MAX_MANIFEST_BYTES) {
      return {
        exists: true,
        valid: false,
        manifest: null,
        error: `Manifest exceeds ${MAX_MANIFEST_BYTES} bytes limit (${stat.size} bytes)`,
        errorCode: "MANIFEST_TOO_LARGE",
        lastModifiedAt: stat.mtime.toISOString(),
      };
    }
    statMtime = stat.mtime.toISOString();
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT") {
      return {
        exists: false,
        valid: false,
        manifest: null,
        error: "Missing package.json",
        errorCode: "PATH_NOT_FOUND",
        lastModifiedAt: null,
      };
    }
    return {
      exists: false,
      valid: false,
      manifest: null,
      error: (error as Error).message,
      errorCode: code === "EACCES" || code === "EPERM" ? "PERMISSION_DENIED" : "FILESYSTEM_ERROR",
      lastModifiedAt: null,
    };
  }

  try {
    const content = await fs.readFile(packageJsonPath, "utf8");
    const parsed: unknown = JSON.parse(content);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {
        exists: true,
        valid: false,
        manifest: null,
        error: "package.json root must be a JSON object",
        errorCode: "INVALID_MANIFEST",
        lastModifiedAt: statMtime,
      };
    }
    const raw = parsed as Record<string, unknown>;
    const engines =
      raw.engines && typeof raw.engines === "object" && !Array.isArray(raw.engines)
        ? (raw.engines as Record<string, unknown>)
        : null;

    return {
      exists: true,
      valid: true,
      manifest: {
        name: typeof raw.name === "string" && raw.name.trim().length > 0 ? raw.name.trim() : null,
        version: typeof raw.version === "string" ? raw.version : null,
        private: typeof raw.private === "boolean" ? raw.private : null,
        packageManager: typeof raw.packageManager === "string" ? raw.packageManager : null,
        enginesNode: engines && typeof engines.node === "string" ? engines.node : null,
        workspaces: parseWorkspacesField(raw.workspaces),
        dependencies: toStringRecord(raw.dependencies),
        devDependencies: toStringRecord(raw.devDependencies),
        peerDependencies: toStringRecord(raw.peerDependencies),
        optionalDependencies: toStringRecord(raw.optionalDependencies),
        scripts: toStringRecord(raw.scripts),
        raw,
      },
      error: null,
      lastModifiedAt: statMtime,
    };
  } catch (error) {
    return {
      exists: true,
      valid: false,
      manifest: null,
      error: `Invalid package.json: ${(error as Error).message}`,
      lastModifiedAt: statMtime,
    };
  }
}

export function countManifestDependencies(manifest: ParsedPackageManifest): DependencyCountSummary {
  const dependencies: Dependency[] = [];
  const sections: ReadonlyArray<{
    section: Dependency["section"];
    entries: Record<string, string>;
  }> = [
    { section: "dependencies", entries: manifest.dependencies },
    { section: "devDependencies", entries: manifest.devDependencies },
    { section: "peerDependencies", entries: manifest.peerDependencies },
    { section: "optionalDependencies", entries: manifest.optionalDependencies },
  ];

  for (const { section, entries } of sections) {
    for (const [name, versionRaw] of Object.entries(entries)) {
      dependencies.push({
        name,
        section,
        version: parseDependencyVersion(versionRaw),
      });
    }
  }

  return {
    dependencyCount: Object.keys(manifest.dependencies).length,
    devDependencyCount: Object.keys(manifest.devDependencies).length,
    peerDependencyCount: Object.keys(manifest.peerDependencies).length,
    optionalDependencyCount: Object.keys(manifest.optionalDependencies).length,
    dependencies,
  };
}

/**
 * Parses pnpm-workspace.yaml packages entries safely using pure string scanning (no eval/YAML code tags).
 */
export async function parsePnpmWorkspaceYaml(workspaceYamlPath: string): Promise<string[]> {
  try {
    const stat = await fs.lstat(workspaceYamlPath);
    if (stat.isSymbolicLink() || !stat.isFile()) {
      return [];
    }
    const content = await fs.readFile(workspaceYamlPath, "utf8");
    const lines = content.split(/\r?\n/);
    const patterns: string[] = [];
    let inPackages = false;

    for (const rawLine of lines) {
      const stripped = rawLine.replace(/#.*$/, "").trimEnd();
      if (!stripped.trim()) {
        continue;
      }
      if (/^packages\s*:/.test(stripped.trim())) {
        inPackages = true;
        continue;
      }
      if (inPackages) {
        if (!/^\s+/.test(stripped) && !/^\s*-/.test(stripped)) {
          inPackages = false;
          continue;
        }
        const match = /^\s*-\s*['"]?([^'"]+?)['"]?\s*$/.exec(stripped);
        if (match?.[1]) {
          patterns.push(match[1].trim());
        }
      }
    }
    return patterns;
  } catch {
    return [];
  }
}

async function fileExistsRegular(filePath: string): Promise<boolean> {
  try {
    const stat = await fs.lstat(filePath);
    return !stat.isSymbolicLink() && stat.isFile();
  } catch {
    return false;
  }
}

export async function checkGlobalExecutableVersion(
  command: string,
  args: readonly string[] = ["--version"],
): Promise<ExecutableCheckResult> {
  // Never run from a project directory; run from safe system root so project-local shims are never executed.
  const isWindows = process.platform === "win32";
  const safeCwd = isWindows ? process.env.SystemRoot || "C:\\Windows" : "/";
  const needsCmdWrapper =
    isWindows && (command === "npm" || command === "pnpm" || command === "yarn");
  const executable = needsCmdWrapper ? process.env.ComSpec || "cmd.exe" : command;
  const execArgs = needsCmdWrapper ? ["/d", "/c", command, ...args] : [...args];

  try {
    const { stdout } = await execFileAsync(executable, execArgs, {
      cwd: safeCwd,
      timeout: 3000,
      windowsHide: true,
      shell: false,
    });
    const version = stdout.trim().split(/\r?\n/)[0]?.trim() ?? null;
    return {
      available: true,
      version,
      executablePath: null,
      error: null,
    };
  } catch (error) {
    const err = error as NodeJS.ErrnoException;
    return {
      available: false,
      version: null,
      executablePath: null,
      error: err.code === "ENOENT" ? `${command} not found in PATH` : err.message,
    };
  }
}

abstract class BasePackageManagerAdapter implements PackageManagerAdapter {
  abstract readonly id: Exclude<PackageManager, "unknown">;
  abstract readonly lockfileNames: readonly string[];

  async detect(projectDir: string, manifest: ParsedPackageManifest | null): Promise<boolean> {
    const lockfiles = await this.detectLockfiles(projectDir);
    if (lockfiles.length > 0) {
      return true;
    }
    if (manifest?.packageManager?.startsWith(`${this.id}@`)) {
      return true;
    }
    return false;
  }

  async detectVersion(): Promise<ExecutableCheckResult> {
    return checkGlobalExecutableVersion(this.id, ["--version"]);
  }

  async detectLockfiles(projectDir: string): Promise<string[]> {
    const found: string[] = [];
    for (const filename of this.lockfileNames) {
      const fullPath = path.join(projectDir, filename);
      if (await fileExistsRegular(fullPath)) {
        found.push(fullPath);
      }
    }
    return found;
  }

  async parseManifest(packageJsonPath: string): Promise<ManifestParseResult> {
    return parsePackageManifestFile(packageJsonPath);
  }

  countDependencies(manifest: ParsedPackageManifest): DependencyCountSummary {
    return countManifestDependencies(manifest);
  }

  async identifyWorkspaces(
    _projectDir: string,
    manifest: ParsedPackageManifest | null,
  ): Promise<WorkspaceDetectionResult> {
    if (manifest && manifest.workspaces.length > 0) {
      return {
        isWorkspaceRoot: true,
        patterns: manifest.workspaces,
        source: "package.json",
      };
    }
    return {
      isWorkspaceRoot: false,
      patterns: [],
      source: null,
    };
  }

  abstract suggestInstallCommands(hasLockfile: boolean): string[];

  findConflicts(
    detectedLockfiles: readonly string[],
    manifest: ParsedPackageManifest | null,
  ): string[] {
    const conflicts: string[] = [];
    const distinctManagers = new Set<string>();
    for (const lf of detectedLockfiles) {
      const base = path.basename(lf);
      if (base === "package-lock.json" || base === "npm-shrinkwrap.json")
        distinctManagers.add("npm");
      else if (base === "pnpm-lock.yaml") distinctManagers.add("pnpm");
      else if (base === "yarn.lock") distinctManagers.add("yarn");
      else if (base === "bun.lock" || base === "bun.lockb") distinctManagers.add("bun");
    }
    if (distinctManagers.size > 1) {
      conflicts.push(
        `Multiple competing lockfiles found (${Array.from(distinctManagers).join(", ")})`,
      );
    }
    if (manifest?.packageManager) {
      const declared = manifest.packageManager.split("@")[0];
      if (declared && distinctManagers.size === 1 && !distinctManagers.has(declared)) {
        conflicts.push(
          `packageManager declares "${manifest.packageManager}" but lockfile belongs to ${Array.from(distinctManagers).join(", ")}`,
        );
      }
    }
    return conflicts;
  }
}

export class NpmAdapter extends BasePackageManagerAdapter {
  readonly id = "npm" as const;
  readonly lockfileNames = ["package-lock.json", "npm-shrinkwrap.json"] as const;

  suggestInstallCommands(hasLockfile: boolean): string[] {
    return hasLockfile ? ["npm ci", "npm install"] : ["npm install"];
  }
}

export class PnpmAdapter extends BasePackageManagerAdapter {
  readonly id = "pnpm" as const;
  readonly lockfileNames = ["pnpm-lock.yaml"] as const;

  override async detect(
    projectDir: string,
    manifest: ParsedPackageManifest | null,
  ): Promise<boolean> {
    if (await super.detect(projectDir, manifest)) {
      return true;
    }
    return fileExistsRegular(path.join(projectDir, "pnpm-workspace.yaml"));
  }

  override async identifyWorkspaces(
    projectDir: string,
    manifest: ParsedPackageManifest | null,
  ): Promise<WorkspaceDetectionResult> {
    const yamlPath = path.join(projectDir, "pnpm-workspace.yaml");
    if (await fileExistsRegular(yamlPath)) {
      const patterns = await parsePnpmWorkspaceYaml(yamlPath);
      return {
        isWorkspaceRoot: true,
        patterns,
        source: "pnpm-workspace.yaml",
      };
    }
    return super.identifyWorkspaces(projectDir, manifest);
  }

  suggestInstallCommands(hasLockfile: boolean): string[] {
    return hasLockfile ? ["pnpm install --frozen-lockfile", "pnpm install"] : ["pnpm install"];
  }
}

export class YarnAdapter extends BasePackageManagerAdapter {
  readonly id = "yarn" as const;
  readonly lockfileNames = ["yarn.lock"] as const;

  suggestInstallCommands(hasLockfile: boolean): string[] {
    return hasLockfile ? ["yarn install --frozen-lockfile", "yarn install"] : ["yarn install"];
  }
}

export class BunAdapter extends BasePackageManagerAdapter {
  readonly id = "bun" as const;
  readonly lockfileNames = ["bun.lock", "bun.lockb"] as const;

  suggestInstallCommands(hasLockfile: boolean): string[] {
    return hasLockfile ? ["bun install --frozen-lockfile", "bun install"] : ["bun install"];
  }
}

export function getPackageManagerAdapters(): readonly PackageManagerAdapter[] {
  return [new PnpmAdapter(), new NpmAdapter(), new YarnAdapter(), new BunAdapter()];
}

export async function detectAllLockfiles(projectDir: string): Promise<string[]> {
  const lockfiles: string[] = [];
  for (const filename of LOCKFILE_NAMES) {
    const candidate = path.join(projectDir, filename);
    if (await fileExistsRegular(candidate)) {
      lockfiles.push(candidate);
    }
  }
  return lockfiles;
}

export async function detectPackageManagerForProject(
  projectDir: string,
  manifest: ParsedPackageManifest | null,
): Promise<PackageManagerDetection> {
  const adapters = getPackageManagerAdapters();
  const lockfiles = await detectAllLockfiles(projectDir);
  const firstAdapter = adapters[0];
  const conflicts = firstAdapter ? firstAdapter.findConflicts(lockfiles, manifest) : [];

  // Prefer declared packageManager if matching lockfile exists, otherwise prefer lockfile order: pnpm -> npm -> yarn -> bun
  let detectedManager: PackageManager = "unknown";

  if (manifest?.packageManager) {
    const declared = manifest.packageManager.split("@")[0];
    if (declared === "pnpm" || declared === "npm" || declared === "yarn" || declared === "bun") {
      detectedManager = declared;
    }
  }

  if (detectedManager === "unknown") {
    for (const adapter of adapters) {
      if (await adapter.detect(projectDir, manifest)) {
        detectedManager = adapter.id;
        break;
      }
    }
  }

  const activeAdapter = adapters.find((adapter) => adapter.id === detectedManager);
  const suggestedInstallCommands = activeAdapter
    ? activeAdapter.suggestInstallCommands(lockfiles.length > 0)
    : ["pnpm install"];

  return {
    manager: detectedManager,
    lockfiles,
    declaredPackageManager: manifest?.packageManager ?? null,
    conflicts,
    suggestedInstallCommands,
  };
}

export function createPhaseOneReadOnlyLifecycleStub(): DependencyLifecycleOperations {
  const unsupported = async (operation: string): Promise<DependencyOperationResult> => ({
    executed: false,
    supportedInCurrentPhase: false,
    reason: `Dependency operation "${operation}" is planned for a future phase; Phase 1 is strictly read-only.`,
  });

  return {
    install: () => unsupported("install"),
    restore: () => unsupported("restore"),
    migrate: () => unsupported("migrate"),
    verify: () => unsupported("verify"),
    prune: () => unsupported("prune"),
    deduplicate: () => unsupported("deduplicate"),
    offlineInstall: () => unsupported("offlineInstall"),
  };
}

export * from "./matrix.js";
export * from "./restore.js";
export * from "./execution/trusted-exec.js";
export * from "./adapters/capabilities.js";
export * from "./graphs/normalize.js";
export * from "./compatibility/assessment.js";
