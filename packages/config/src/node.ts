import os from "node:os";
import path from "node:path";
import fs from "node:fs/promises";
import { OrbitConfigSchema, type OrbitConfig } from "@orbit/types";
import { DEFAULT_ORBIT_CONFIG } from "./index.js";

export async function loadOrbitConfigFromDirectory(directory: string): Promise<{
  config: OrbitConfig;
  configPath: string | null;
  warning: string | null;
}> {
  const candidates = ["orbit.config.json", ".orbitrc.json"];
  for (const filename of candidates) {
    const candidatePath = path.join(directory, filename);
    try {
      const raw = await fs.readFile(candidatePath, "utf8");
      const parsed: unknown = JSON.parse(raw);
      const validated = OrbitConfigSchema.safeParse(parsed);
      if (!validated.success) {
        return {
          config: DEFAULT_ORBIT_CONFIG,
          configPath: candidatePath,
          warning: `Invalid configuration in ${filename}: ${validated.error.issues[0]?.message ?? "schema mismatch"}`,
        };
      }
      return {
        config: validated.data,
        configPath: candidatePath,
        warning: null,
      };
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === "ENOENT") {
        continue;
      }
      return {
        config: DEFAULT_ORBIT_CONFIG,
        configPath: candidatePath,
        warning: `Failed to read ${filename}: ${(error as Error).message}`,
      };
    }
  }

  return {
    config: DEFAULT_ORBIT_CONFIG,
    configPath: null,
    warning: null,
  };
}

/**
 * Resolves the OS-appropriate application data directory for Orbit's local index and metadata.
 * Never writes inside discovered user project folders.
 */
export function resolveOrbitAppDataDir(
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform,
  homeDir: string = os.homedir(),
): string {
  if (env.ORBIT_DATA_DIR && env.ORBIT_DATA_DIR.trim().length > 0) {
    return path.resolve(env.ORBIT_DATA_DIR.trim());
  }

  if (platform === "win32") {
    const localAppData = env.LOCALAPPDATA || path.join(homeDir, "AppData", "Local");
    return path.join(localAppData, "LostGit", "Orbit");
  }

  if (platform === "darwin") {
    return path.join(homeDir, "Library", "Application Support", "Orbit");
  }

  const xdgDataHome = env.XDG_DATA_HOME || path.join(homeDir, ".local", "share");
  return path.join(xdgDataHome, "orbit");
}

/**
 * Resolves the private Orbit-managed quarantine root directory, supporting explicit overrides
 * (`ORBIT_QUARANTINE_DIR`) and defaulting inside Orbit's application data directory.
 */
export function resolveOrbitQuarantineDir(
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform,
  homeDir: string = os.homedir(),
): string {
  if (env.ORBIT_QUARANTINE_DIR && env.ORBIT_QUARANTINE_DIR.trim().length > 0) {
    return path.resolve(env.ORBIT_QUARANTINE_DIR.trim());
  }
  return path.join(resolveOrbitAppDataDir(env, platform, homeDir), "quarantine");
}

/**
 * Resolves the private directory for stored Orbit hibernation restoration manifests.
 */
export function resolveOrbitManifestsDir(
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform,
  homeDir: string = os.homedir(),
): string {
  return path.join(resolveOrbitAppDataDir(env, platform, homeDir), "manifests");
}

/**
 * Resolves the private Orbit-owned directory for isolated staged migrations.
 * Never places staging trees inside discovered user projects.
 */
export function resolveOrbitStagingDir(
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform,
  homeDir: string = os.homedir(),
): string {
  if (env.ORBIT_STAGING_DIR && env.ORBIT_STAGING_DIR.trim().length > 0) {
    return path.resolve(env.ORBIT_STAGING_DIR.trim());
  }
  return path.join(resolveOrbitAppDataDir(env, platform, homeDir), "staging");
}

/**
 * Resolves the private Orbit-owned backup directory for migration rollback artifacts.
 */
export function resolveOrbitMigrationBackupsDir(
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform,
  homeDir: string = os.homedir(),
): string {
  if (env.ORBIT_MIGRATION_BACKUPS_DIR && env.ORBIT_MIGRATION_BACKUPS_DIR.trim().length > 0) {
    return path.resolve(env.ORBIT_MIGRATION_BACKUPS_DIR.trim());
  }
  return path.join(resolveOrbitAppDataDir(env, platform, homeDir), "migration-backups");
}
