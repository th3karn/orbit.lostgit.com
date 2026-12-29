import fs from "node:fs/promises";
import path from "node:path";
import type { PackageManager } from "@orbit/types";

export interface LockedRestoreCommandSpec {
  packageManager: PackageManager;
  executable: string;
  args: string[];
  requiresNetwork: boolean;
  scriptExecutionDisabled: boolean;
  supported: boolean;
  warnings: string[];
}

export interface RestoreCommandBuildOptions {
  lockfilePaths: readonly string[];
  yarnMajorVersion?: number | null | undefined;
  offline?: boolean | undefined;
  disableScripts?: boolean | undefined;
}

/**
 * Builds structured package manager restoration command argv arrays (never concatenated
 * shell strings) preserving the project's original package manager and lockfile semantics.
 */
export function buildLockedRestoreCommand(
  manager: PackageManager,
  options: RestoreCommandBuildOptions,
): LockedRestoreCommandSpec {
  const warnings: string[] = [];
  const disableScripts = options.disableScripts ?? true;
  const offline = options.offline ?? false;
  const hasLockfile = options.lockfilePaths.length > 0;

  if (!hasLockfile) {
    warnings.push(
      "No verified lockfile detected; locked reproducible installation cannot run cleanly.",
    );
  }

  switch (manager) {
    case "npm": {
      const args = ["ci"];
      if (disableScripts) {
        args.push("--ignore-scripts");
        warnings.push(
          "Lifecycle scripts disabled (--ignore-scripts); native addons or build steps may require explicit trusted execution.",
        );
      }
      if (offline) {
        args.push("--offline");
      }
      return {
        packageManager: "npm",
        executable: "npm",
        args,
        requiresNetwork: !offline,
        scriptExecutionDisabled: disableScripts,
        supported: hasLockfile,
        warnings,
      };
    }

    case "pnpm": {
      const args = ["install", "--frozen-lockfile"];
      if (disableScripts) {
        args.push("--ignore-scripts", "--ignore-pnpmfile");
        warnings.push(
          "Lifecycle scripts and .pnpmfile.cjs hooks disabled (--ignore-scripts --ignore-pnpmfile); native postinstall steps require trusted wake approval.",
        );
      }
      if (offline) {
        args.push("--offline");
      }
      return {
        packageManager: "pnpm",
        executable: "pnpm",
        args,
        requiresNetwork: !offline,
        scriptExecutionDisabled: disableScripts,
        supported: hasLockfile,
        warnings,
      };
    }

    case "yarn": {
      const isBerry = (options.yarnMajorVersion ?? 1) >= 2;
      const args = isBerry ? ["install", "--immutable"] : ["install", "--frozen-lockfile"];
      if (disableScripts && !isBerry) {
        args.push("--ignore-scripts");
      }
      if (offline && !isBerry) {
        args.push("--offline");
      }
      if (disableScripts) {
        warnings.push(
          isBerry
            ? "Modern Yarn disables untrusted scripts differently via YARN_ENABLE_SCRIPTS=0 env; verify workspace configuration."
            : "Lifecycle scripts disabled (--ignore-scripts).",
        );
      }
      return {
        packageManager: "yarn",
        executable: "yarn",
        args,
        requiresNetwork: !offline,
        scriptExecutionDisabled: disableScripts,
        supported: hasLockfile,
        warnings,
      };
    }

    case "bun": {
      const args = ["install", "--frozen-lockfile"];
      if (disableScripts) {
        args.push("--ignore-scripts");
      }
      if (offline) {
        warnings.push(
          "Bun offline restoration depends on local cache availability and cannot guarantee complete offline installs.",
        );
      }
      return {
        packageManager: "bun",
        executable: "bun",
        args,
        requiresNetwork: !offline,
        scriptExecutionDisabled: disableScripts,
        supported: hasLockfile,
        warnings,
      };
    }

    default:
      return {
        packageManager: "unknown",
        executable: "pnpm",
        args: ["install", "--frozen-lockfile"],
        requiresNetwork: !offline,
        scriptExecutionDisabled: disableScripts,
        supported: false,
        warnings: [
          "Package manager could not be reliably determined; manual restoration required.",
        ],
      };
  }
}

export async function inspectProjectRestorationPrereqs(projectDir: string): Promise<{
  hasPmConfigFiles: boolean;
  hasEnvFiles: boolean;
  yarnMajorVersion: number | null;
}> {
  let hasPmConfigFiles = false;
  for (const name of [".npmrc", ".yarnrc", ".yarnrc.yml"]) {
    try {
      const st = await fs.lstat(path.join(projectDir, name));
      if (st.isFile()) {
        hasPmConfigFiles = true;
        break;
      }
    } catch {
      // ignore
    }
  }

  let hasEnvFiles = false;
  try {
    const entries = await fs.readdir(projectDir);
    hasEnvFiles = entries.some((name) => name === ".env" || name.startsWith(".env."));
  } catch {
    hasEnvFiles = false;
  }

  let yarnMajorVersion: number | null = null;
  try {
    const st = await fs.lstat(path.join(projectDir, ".yarnrc.yml"));
    if (st.isFile()) {
      yarnMajorVersion = 4;
    }
  } catch {
    // Check yarn.lock header for __metadata: (Yarn Berry v2+) without executing anything
    try {
      const lockHead = await fs.readFile(path.join(projectDir, "yarn.lock"), "utf8");
      if (lockHead.slice(0, 512).includes("__metadata:")) {
        yarnMajorVersion = 3;
      } else {
        yarnMajorVersion = 1;
      }
    } catch {
      yarnMajorVersion = null;
    }
  }

  return { hasPmConfigFiles, hasEnvFiles, yarnMajorVersion };
}
