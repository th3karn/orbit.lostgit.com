import { invoke } from "@tauri-apps/api/core";
import type { ResourceProfilePreference } from "../types/desktop.js";

export interface DesktopRuntimeStatus {
  tauriAvailable: boolean;
  os: string;
  arch: string;
  version: string;
  protocolVersion: string | null;
  logicalCpus: number | null;
  scannerIntegration: "tauri-rust-native" | "browser-preview-unavailable";
  message: string;
}

export interface DirectoryMarkerInspection {
  path: string;
  is_directory: boolean;
  detected_markers: string[];
  skipped_symlinks: number;
}

export interface NativeEngineHealthDto {
  status: string;
  version: {
    engineVersion: string;
    protocolVersion: string;
    schemaVersion: string;
    phase: string;
  };
  platform: {
    os: string;
    arch: string;
    logicalCpus: number;
    physicalAllocationSupported: boolean;
    hardLinkIdentitySupported: boolean;
    symlinkFollowingDefault: boolean;
    longPathsNote: string;
  };
  capabilities: {
    supportsNativeScan: boolean;
    supportsNativeStorageAllocation: boolean;
    supportsNativeDuplicateHashing: boolean;
    supportsByteVerification: boolean;
    supportsSqliteBatchContract: boolean;
    supportsFilesystemWatcher: boolean;
    supportsCooperativeCancellation: boolean;
    supportsResourceProfiles: boolean;
    requiresNodeRuntime: boolean;
    telemetryEnabled: boolean;
    limitations: string[];
  };
  metrics: {
    activeTasks: number;
    queuedTasks: number;
    processRssBytes: string | null;
    cpuPercent: string | null;
    activeProfile: ResourceProfilePreference;
    softMemoryBudgetMb: number | null;
    throttledEvents: number;
    limitations: string[];
  };
  watcherEnabled: boolean;
  watchedRoots: string[];
}

export interface NativeScanResultDto {
  schemaVersion: string;
  engine: string;
  roots: string[];
  projects: Array<{
    id: string;
    name: string;
    path: string;
    packageManager: string;
    frameworks: string[];
    lockfilePaths: string[];
    dependencyCount: number;
    devDependencyCount: number;
    hasNodeModules: boolean;
    hasGitRepository: boolean;
    isWorkspaceRoot: boolean;
    logicalDependencyBytes: string | null;
    logicalCacheBytes: string | null;
    logicalBuildBytes: string | null;
    allocatedPhysicalBytes: string | null;
    warnings: string[];
  }>;
  directoriesProcessed: number;
  filesProcessed: number;
  skippedSymlinks: number;
  durationMs: number;
  cancelled: boolean;
  partial: boolean;
}

export function isTauriEnvironment(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export async function fetchDesktopRuntimeStatus(): Promise<DesktopRuntimeStatus> {
  if (!isTauriEnvironment()) {
    return {
      tauriAvailable: false,
      os: "browser",
      arch: "web",
      version: "0.6.0",
      protocolVersion: null,
      logicalCpus: null,
      scannerIntegration: "browser-preview-unavailable",
      message:
        "Running in Vite browser preview mode. Import Orbit JSON reports locally or launch via Tauri 2 for live Rust engine scanning.",
    };
  }

  try {
    const status = await invoke<{
      os: string;
      arch: string;
      version: string;
      protocol_version?: string;
      logical_cpus?: number;
      native_engine_phase: string;
    }>("get_orbit_desktop_status");
    return {
      tauriAvailable: true,
      os: status.os,
      arch: status.arch,
      version: status.version,
      protocolVersion: status.protocol_version ?? "1.0.0",
      logicalCpus: status.logical_cpus ?? null,
      scannerIntegration: "tauri-rust-native",
      message: `Connected to Tauri 2 native engine (${status.native_engine_phase}).`,
    };
  } catch (error) {
    return {
      tauriAvailable: false,
      os: "unknown",
      arch: "unknown",
      version: "0.6.0",
      protocolVersion: null,
      logicalCpus: null,
      scannerIntegration: "browser-preview-unavailable",
      message: error instanceof Error ? error.message : String(error),
    };
  }
}

export async function fetchNativeEngineHealth(): Promise<NativeEngineHealthDto | null> {
  if (!isTauriEnvironment()) return null;
  try {
    return await invoke<NativeEngineHealthDto>("get_engine_health");
  } catch {
    return null;
  }
}

export async function setNativeExecutionProfile(
  profile: ResourceProfilePreference,
): Promise<boolean> {
  if (!isTauriEnvironment()) return false;
  await invoke("set_execution_profile", { profile });
  return true;
}

export async function cancelNativeTask(taskId: string): Promise<boolean> {
  if (!isTauriEnvironment()) return false;
  await invoke("cancel_task", { taskId });
  return true;
}

export async function inspectDirectoryWithNativeBridge(
  directoryPath: string,
): Promise<DirectoryMarkerInspection> {
  if (!isTauriEnvironment()) {
    throw new Error(
      "Native scanner bridge is unavailable in standalone browser preview. Launch via `pnpm dev:desktop` or use `pnpm orbit scan` locally.",
    );
  }
  return invoke<DirectoryMarkerInspection>("preview_directory_markers", {
    directoryPath,
  });
}

export async function startNativeProjectScan(params: {
  roots: string[];
  maxDepth: number;
  excludeDirs: string[];
  measureStorage: boolean;
  profile: ResourceProfilePreference;
}): Promise<NativeScanResultDto> {
  if (!isTauriEnvironment()) {
    throw new Error(
      "Live native scanning requires the Tauri 2 desktop runtime. In browser preview, import a real JSON report exported by `orbit report . --format json`.",
    );
  }
  return invoke<NativeScanResultDto>("start_project_scan", {
    request: {
      roots: params.roots,
      maxDepth: params.maxDepth,
      excludeDirs: params.excludeDirs,
      measureStorage: params.measureStorage,
      followSymlinks: false,
      profile: params.profile,
    },
  });
}
