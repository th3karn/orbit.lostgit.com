import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import type { BackendVersionInfo, DependencyBackend } from "@orbit/types";

const SENSITIVE_ENV_KEY_RE =
  /(?:TOKEN|SECRET|PASSWORD|API_KEY|PRIVATE_KEY|ACCESS_KEY|DATABASE_URL|SUPABASE_SERVICE|AWS_SECRET|NPM_TOKEN|AUTH)/i;

const REDACTION_RULES: readonly { pattern: RegExp; replacement: string }[] = [
  { pattern: /(_authToken\s*=\s*)([^\s&"']+)/gi, replacement: "$1[REDACTED]" },
  { pattern: /(_password\s*=\s*)([^\s&"']+)/gi, replacement: "$1[REDACTED]" },
  { pattern: /(Bearer\s+)([A-Za-z0-9._~+/=-]{8,})/gi, replacement: "$1[REDACTED]" },
  { pattern: /(gh[pousr]_[A-Za-z0-9]{12,})/g, replacement: "[REDACTED]" },
  { pattern: /(npm_[A-Za-z0-9]{16,})/g, replacement: "[REDACTED]" },
  { pattern: /(https?:\/\/[^:/@\s]+:)([^@/\s]+)(@)/gi, replacement: "$1[REDACTED]$3" },
];

export function redactCredentialsFromOutput(input: string): string {
  let out = input;
  for (const rule of REDACTION_RULES) {
    out = out.replace(rule.pattern, rule.replacement);
  }
  return out;
}

export interface SanitizedEnvOptions {
  baseEnv?: NodeJS.ProcessEnv | undefined;
  extraEnv?: Record<string, string> | undefined;
  preserveRegistryAuth?: boolean | undefined;
  disableScripts?: boolean | undefined;
  storeDir?: string | undefined;
  cacheDir?: string | undefined;
  stateDir?: string | undefined;
  backend?: DependencyBackend | undefined;
}

export function buildSanitizedSubprocessEnv(options: SanitizedEnvOptions = {}): NodeJS.ProcessEnv {
  const source = options.baseEnv ?? process.env;
  const result: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(source)) {
    if (v === undefined) continue;
    if (k === "NODE_PATH") continue;
    if (!options.preserveRegistryAuth && SENSITIVE_ENV_KEY_RE.test(k)) {
      continue;
    }
    result[k] = v;
  }

  result.CI = result.CI ?? "1";
  result.COREPACK_ENABLE_DOWNLOAD_PROMPT = "0";
  result.NO_UPDATE_NOTIFIER = "1";
  result.ADBLOCK = "1";

  if (options.backend === "yarn-modern" && options.disableScripts !== false) {
    result.YARN_ENABLE_SCRIPTS = "0";
  }
  if (options.storeDir) {
    result.pnpm_config_store_dir = options.storeDir;
  }
  if (options.stateDir) {
    result.pnpm_config_state_dir = options.stateDir;
  }
  if (options.cacheDir) {
    result.npm_config_cache = options.cacheDir;
  }
  if (options.extraEnv) {
    for (const [k, v] of Object.entries(options.extraEnv)) {
      result[k] = v;
    }
  }
  return result;
}

function isInsideNodeModulesBin(candidatePath: string): boolean {
  const norm = candidatePath.replace(/\\/g, "/").toLowerCase();
  return norm.includes("/node_modules/.bin");
}

async function fileExists(filePath: string): Promise<boolean> {
  try {
    const st = await fs.lstat(filePath);
    return !st.isDirectory() && !st.isSymbolicLink();
  } catch {
    return false;
  }
}

/**
 * Allows real global package-manager symlinks (e.g. pnpm/action-setup, Corepack, Homebrew, nvm)
 * while strictly rejecting directories and anything resolving inside `/node_modules/.bin`.
 */
async function trustedGlobalExecutableExists(filePath: string): Promise<boolean> {
  try {
    if (isInsideNodeModulesBin(filePath)) return false;
    const real = await fs.realpath(filePath);
    if (isInsideNodeModulesBin(real)) return false;
    const st = await fs.stat(real);
    return st.isFile();
  } catch {
    return false;
  }
}

export interface ResolvedExecutable {
  backend: DependencyBackend;
  executable: string;
  prefixArgs: string[];
  invocationKind: BackendVersionInfo["invocationKind"];
  scriptPath: string | null;
}

/**
 * Resolves a trusted global package manager executable WITHOUT consulting project-local
 * `./node_modules/.bin` and WITHOUT invoking a shell (`shell: false`).
 * On Windows, prefers native `pnpm.exe` or `node.exe <npm-cli.js>` to avoid `.cmd` shims.
 */
export async function resolveTrustedBackendExecutable(
  backend: DependencyBackend,
): Promise<ResolvedExecutable | null> {
  if (backend === "unknown") return null;

  const toolName = backend === "yarn-classic" || backend === "yarn-modern" ? "yarn" : backend;
  const pathEntries = (process.env.PATH ?? "")
    .split(path.delimiter)
    .map((p) => p.trim())
    .filter((p) => path.isAbsolute(p) && !isInsideNodeModulesBin(p));

  const nodeDir = path.dirname(process.execPath);
  const appDataNpm =
    process.platform === "win32" && process.env.APPDATA
      ? path.join(process.env.APPDATA, "npm")
      : null;

  if (toolName === "npm") {
    const npmCandidates = [
      path.join(nodeDir, "node_modules", "npm", "bin", "npm-cli.js"),
      ...(appDataNpm ? [path.join(appDataNpm, "node_modules", "npm", "bin", "npm-cli.js")] : []),
      ...pathEntries.map((d) =>
        path.join(d, "..", "lib", "node_modules", "npm", "bin", "npm-cli.js"),
      ),
    ];
    for (const script of npmCandidates) {
      if (await fileExists(script)) {
        return {
          backend,
          executable: process.execPath,
          prefixArgs: [script],
          invocationKind: "node-script",
          scriptPath: script,
        };
      }
    }
    if (process.platform !== "win32") {
      for (const dir of pathEntries) {
        const bin = path.join(dir, "npm");
        if (await trustedGlobalExecutableExists(bin)) {
          return {
            backend,
            executable: bin,
            prefixArgs: [],
            invocationKind: "native-binary",
            scriptPath: null,
          };
        }
      }
    }
    return null;
  }

  if (toolName === "pnpm") {
    const pnpmHome = process.env.PNPM_HOME?.trim() || null;
    const corepackHome = process.env.COREPACK_HOME?.trim() || null;
    const extraDirs = [
      ...(pnpmHome && !isInsideNodeModulesBin(pnpmHome) ? [pnpmHome] : []),
      ...(appDataNpm ? [appDataNpm] : []),
      nodeDir,
    ];
    const searchDirs = [...new Set([...extraDirs, ...pathEntries])];

    const nativeCandidates =
      process.platform === "win32"
        ? searchDirs.flatMap((d) => [
            path.join(d, "pnpm.exe"),
            path.join(d, "node_modules", "pnpm", "pnpm.exe"),
            path.join(d, "global", "node_modules", "pnpm", "pnpm.exe"),
          ])
        : searchDirs.map((d) => path.join(d, "pnpm"));

    for (const bin of nativeCandidates) {
      if (await trustedGlobalExecutableExists(bin)) {
        return {
          backend,
          executable: bin,
          prefixArgs: [],
          invocationKind: "native-binary",
          scriptPath: null,
        };
      }
    }

    const scriptCandidates = [
      ...searchDirs.flatMap((d) => [
        path.join(d, "node_modules", "pnpm", "bin", "pnpm.mjs"),
        path.join(d, "node_modules", "pnpm", "bin", "pnpm.cjs"),
        path.join(d, "node_modules", "pnpm", "dist", "pnpm.cjs"),
        path.join(d, "..", "lib", "node_modules", "pnpm", "bin", "pnpm.mjs"),
        path.join(d, "..", "lib", "node_modules", "pnpm", "bin", "pnpm.cjs"),
        path.join(d, "..", "lib", "node_modules", "pnpm", "dist", "pnpm.cjs"),
      ]),
      ...(corepackHome
        ? [
            path.join(corepackHome, "pnpm", "bin", "pnpm.mjs"),
            path.join(corepackHome, "pnpm", "bin", "pnpm.cjs"),
          ]
        : []),
    ];
    for (const script of scriptCandidates) {
      if (await trustedGlobalExecutableExists(script)) {
        return {
          backend,
          executable: process.execPath,
          prefixArgs: [script],
          invocationKind: "node-script",
          scriptPath: script,
        };
      }
    }
    return null;
  }

  // yarn / bun
  const extCandidates = process.platform === "win32" ? [`${toolName}.exe`] : [toolName];
  for (const dir of pathEntries) {
    for (const name of extCandidates) {
      const bin = path.join(dir, name);
      if (await trustedGlobalExecutableExists(bin)) {
        return {
          backend,
          executable: bin,
          prefixArgs: [],
          invocationKind: "native-binary",
          scriptPath: null,
        };
      }
    }
  }
  return null;
}

export interface RunCommandResult {
  exitCode: number;
  stdout: string;
  stderr: string;
  durationMs: number;
  timedOut: boolean;
  cancelled: boolean;
}

export async function runTrustedBackendCommand(params: {
  resolved: ResolvedExecutable;
  args: readonly string[];
  cwd: string;
  env?: NodeJS.ProcessEnv | undefined;
  timeoutMs?: number | undefined;
  signal?: AbortSignal | undefined;
  maxBufferBytes?: number | undefined;
}): Promise<RunCommandResult> {
  const start = performance.now();
  if (params.signal?.aborted) {
    return {
      exitCode: 130,
      stdout: "",
      stderr: "Operation cancelled before launch.",
      durationMs: 0,
      timedOut: false,
      cancelled: true,
    };
  }

  return new Promise((resolve) => {
    let cancelled = false;
    const child = execFile(
      params.resolved.executable,
      [...params.resolved.prefixArgs, ...params.args],
      {
        cwd: params.cwd,
        env: params.env ?? buildSanitizedSubprocessEnv({ backend: params.resolved.backend }),
        timeout: params.timeoutMs ?? 180_000,
        windowsHide: true,
        shell: false,
        maxBuffer: params.maxBufferBytes ?? 16 * 1024 * 1024,
      },
      (error, stdout, stderr) => {
        if (params.signal) {
          params.signal.removeEventListener("abort", onAbort);
        }
        const durationMs = performance.now() - start;
        const errObj = error as (NodeJS.ErrnoException & { killed?: boolean }) | null;
        const timedOut = Boolean(errObj?.killed && !cancelled);
        const exitCode = cancelled
          ? 130
          : errObj
            ? typeof errObj.code === "number"
              ? errObj.code
              : 1
            : 0;
        resolve({
          exitCode,
          stdout: redactCredentialsFromOutput(stdout ?? ""),
          stderr: redactCredentialsFromOutput(stderr ?? ""),
          durationMs,
          timedOut,
          cancelled,
        });
      },
    );

    const onAbort = () => {
      cancelled = true;
      child.kill("SIGTERM");
    };
    if (params.signal) {
      params.signal.addEventListener("abort", onAbort, { once: true });
    }
  });
}

export async function probeBackendVersion(
  backend: DependencyBackend,
  cwd = process.cwd(),
): Promise<BackendVersionInfo> {
  const resolved = await resolveTrustedBackendExecutable(backend);
  if (!resolved) {
    return {
      backend,
      available: false,
      version: null,
      major: null,
      executablePath: null,
      invocationKind: "missing",
      scriptPath: null,
      error: `Trusted executable for "${backend}" was not found in global PATH.`,
    };
  }

  const res = await runTrustedBackendCommand({
    resolved,
    args: ["--version"],
    cwd,
    timeoutMs: 10_000,
  });

  if (res.exitCode !== 0) {
    return {
      backend,
      available: false,
      version: null,
      major: null,
      executablePath: resolved.executable,
      invocationKind: resolved.invocationKind,
      scriptPath: resolved.scriptPath,
      error: res.stderr.trim() || `Exited with code ${res.exitCode}`,
    };
  }

  const versionStr = res.stdout.trim().split(/\r?\n/)[0]?.trim() ?? "";
  const match = /^v?(\d+)\.\d+\.\d+/.exec(versionStr);
  return {
    backend,
    available: true,
    version: versionStr || null,
    major: match?.[1] ? Number.parseInt(match[1], 10) : null,
    executablePath: resolved.executable,
    invocationKind: resolved.invocationKind,
    scriptPath: resolved.scriptPath,
    error: null,
  };
}
