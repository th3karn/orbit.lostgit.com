export type FrameworkCategory =
  "fullstack" | "frontend" | "backend" | "desktop" | "mobile" | "language" | "tooling";

export interface DetectedTechnology {
  readonly name: string;
  readonly category: FrameworkCategory;
  readonly confidence: "high" | "medium" | "low";
  readonly versionSpec: string | null;
  readonly projectRoot: string;
  readonly evidence: readonly string[];
  readonly limitations: readonly string[];
}

export interface ManifestInput {
  readonly path: string;
  readonly content: string;
}

export interface StaticDependencySummary {
  readonly directCount: number;
  readonly devCount: number;
  readonly optionalCount: number;
  readonly peerCount: number;
  readonly workspaceProtocolCount: number;
  readonly gitRefCount: number;
  readonly localRefCount: number;
  readonly aliasCount: number;
  readonly nativeIndicators: readonly string[];
  readonly packages: readonly {
    readonly name: string;
    readonly spec: string;
    readonly kind: "dependencies" | "devDependencies" | "optionalDependencies" | "peerDependencies";
  }[];
}

export interface ParsedManifestResult {
  readonly ok: boolean;
  readonly path: string;
  readonly projectRoot: string;
  readonly name: string | null;
  readonly packageManagerField: string | null;
  readonly nodeEngineSpec: string | null;
  readonly workspaces: readonly string[];
  readonly hasWorkspacesField: boolean;
  readonly scripts: readonly string[];
  readonly dependencies: StaticDependencySummary;
  readonly error: string | null;
}

const MAX_MANIFEST_BYTES = 2 * 1024 * 1024; // 2 MiB hard static parser bound
const NATIVE_PACKAGE_HINTS = [
  "node-gyp",
  "node-pre-gyp",
  "sharp",
  "sqlite3",
  "better-sqlite3",
  "bcrypt",
  "argon2",
  "canvas",
  "esbuild",
  "swc",
  "playwright",
  "puppeteer",
] as const;

function sanitizeDependencySpec(raw: string): string {
  // Never persist credentials embedded inside git/http dependency URLs.
  return raw
    .replace(/(https?:\/\/)[^/@\s]+:[^/@\s]+@/gi, "$1[REDACTED]@")
    .replace(/gh[pousr]_[A-Za-z0-9_]+/g, "[REDACTED_TOKEN]");
}

function directoryOf(filePath: string): string {
  const normalized = filePath.replace(/\\/g, "/");
  const idx = normalized.lastIndexOf("/");
  return idx <= 0 ? "." : normalized.slice(0, idx);
}

function isStringRecord(value: unknown): value is Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  return Object.values(value).every((v) => typeof v === "string");
}

function emptyDeps(): StaticDependencySummary {
  return {
    directCount: 0,
    devCount: 0,
    optionalCount: 0,
    peerCount: 0,
    workspaceProtocolCount: 0,
    gitRefCount: 0,
    localRefCount: 0,
    aliasCount: 0,
    nativeIndicators: [],
    packages: [],
  };
}

export function parsePackageManifestStatic(input: ManifestInput): ParsedManifestResult {
  const projectRoot = directoryOf(input.path);
  if (Buffer.byteLength(input.content, "utf8") > MAX_MANIFEST_BYTES) {
    return {
      ok: false,
      path: input.path,
      projectRoot,
      name: null,
      packageManagerField: null,
      nodeEngineSpec: null,
      workspaces: [],
      hasWorkspacesField: false,
      scripts: [],
      dependencies: emptyDeps(),
      error: "Manifest exceeds static analysis size limit (2 MiB).",
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(input.content);
  } catch {
    return {
      ok: false,
      path: input.path,
      projectRoot,
      name: null,
      packageManagerField: null,
      nodeEngineSpec: null,
      workspaces: [],
      hasWorkspacesField: false,
      scripts: [],
      dependencies: emptyDeps(),
      error: "Invalid JSON in package.json.",
    };
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return {
      ok: false,
      path: input.path,
      projectRoot,
      name: null,
      packageManagerField: null,
      nodeEngineSpec: null,
      workspaces: [],
      hasWorkspacesField: false,
      scripts: [],
      dependencies: emptyDeps(),
      error: "package.json root must be a JSON object.",
    };
  }

  const record = parsed as Record<string, unknown>;
  const name = typeof record["name"] === "string" ? record["name"].slice(0, 120) : null;
  const packageManagerField =
    typeof record["packageManager"] === "string" ? record["packageManager"].slice(0, 64) : null;
  const engines =
    record["engines"] && typeof record["engines"] === "object"
      ? (record["engines"] as Record<string, unknown>)
      : null;
  const nodeEngineSpec =
    engines && typeof engines["node"] === "string" ? engines["node"].slice(0, 64) : null;

  let workspaces: string[] = [];
  let hasWorkspacesField = false;
  if (Array.isArray(record["workspaces"])) {
    hasWorkspacesField = true;
    workspaces = record["workspaces"].filter((item): item is string => typeof item === "string");
  } else if (
    record["workspaces"] &&
    typeof record["workspaces"] === "object" &&
    Array.isArray((record["workspaces"] as Record<string, unknown>)["packages"])
  ) {
    hasWorkspacesField = true;
    workspaces = (
      (record["workspaces"] as Record<string, unknown>)["packages"] as unknown[]
    ).filter((item): item is string => typeof item === "string");
  }

  const scriptsObj =
    record["scripts"] && typeof record["scripts"] === "object" && !Array.isArray(record["scripts"])
      ? (record["scripts"] as Record<string, unknown>)
      : null;
  // Store script names ONLY — never execute or dump arbitrary script shell commands.
  const scripts = scriptsObj ? Object.keys(scriptsObj).slice(0, 64) : [];

  const kinds = [
    "dependencies",
    "devDependencies",
    "optionalDependencies",
    "peerDependencies",
  ] as const;

  const packages: Array<{
    readonly name: string;
    readonly spec: string;
    readonly kind: (typeof kinds)[number];
  }> = [];
  let directCount = 0;
  let devCount = 0;
  let optionalCount = 0;
  let peerCount = 0;
  let workspaceProtocolCount = 0;
  let gitRefCount = 0;
  let localRefCount = 0;
  let aliasCount = 0;
  const nativeSet = new Set<string>();

  for (const kind of kinds) {
    const rawMap = record[kind];
    if (!isStringRecord(rawMap)) continue;
    for (const [depName, rawSpec] of Object.entries(rawMap)) {
      const safeSpec = sanitizeDependencySpec(rawSpec);
      packages.push({ name: depName, spec: safeSpec, kind });
      if (kind === "dependencies") directCount++;
      if (kind === "devDependencies") devCount++;
      if (kind === "optionalDependencies") optionalCount++;
      if (kind === "peerDependencies") peerCount++;

      if (safeSpec.startsWith("workspace:")) workspaceProtocolCount++;
      if (/^(git\+|git:\/\/|github:|gitlab:)/i.test(safeSpec)) gitRefCount++;
      if (/^(file:|link:)/i.test(safeSpec)) localRefCount++;
      if (safeSpec.startsWith("npm:")) aliasCount++;

      if (
        NATIVE_PACKAGE_HINTS.some(
          (hint) =>
            depName === hint || depName.startsWith(`@${hint}/`) || depName.endsWith(`-${hint}`),
        )
      ) {
        nativeSet.add(depName);
      }
    }
  }

  return {
    ok: true,
    path: input.path,
    projectRoot,
    name,
    packageManagerField,
    nodeEngineSpec,
    workspaces,
    hasWorkspacesField,
    scripts,
    dependencies: {
      directCount,
      devCount,
      optionalCount,
      peerCount,
      workspaceProtocolCount,
      gitRefCount,
      localRefCount,
      aliasCount,
      nativeIndicators: [...nativeSet],
      packages,
    },
    error: null,
  };
}

interface FrameworkRule {
  readonly pkg: string;
  readonly name: string;
  readonly category: FrameworkCategory;
  readonly configHints?: readonly string[];
}

const FRAMEWORK_RULES: readonly FrameworkRule[] = [
  { pkg: "next", name: "Next.js", category: "fullstack", configHints: ["next.config."] },
  { pkg: "nuxt", name: "Nuxt", category: "fullstack", configHints: ["nuxt.config."] },
  {
    pkg: "@sveltejs/kit",
    name: "SvelteKit",
    category: "fullstack",
    configHints: ["svelte.config."],
  },
  { pkg: "@remix-run/react", name: "Remix", category: "fullstack" },
  { pkg: "astro", name: "Astro", category: "fullstack", configHints: ["astro.config."] },
  { pkg: "react", name: "React", category: "frontend" },
  { pkg: "vue", name: "Vue", category: "frontend" },
  { pkg: "@angular/core", name: "Angular", category: "frontend", configHints: ["angular.json"] },
  { pkg: "svelte", name: "Svelte", category: "frontend" },
  { pkg: "vite", name: "Vite", category: "tooling", configHints: ["vite.config."] },
  { pkg: "@nestjs/core", name: "NestJS", category: "backend" },
  { pkg: "express", name: "Express", category: "backend" },
  { pkg: "electron", name: "Electron", category: "desktop" },
  { pkg: "@tauri-apps/api", name: "Tauri", category: "desktop", configHints: ["tauri.conf.json"] },
  { pkg: "react-native", name: "React Native", category: "mobile" },
  { pkg: "typescript", name: "TypeScript", category: "language", configHints: ["tsconfig.json"] },
];

export function detectTechnologiesStatic(params: {
  readonly manifest: ParsedManifestResult;
  readonly repoPaths: readonly string[];
}): DetectedTechnology[] {
  const { manifest, repoPaths } = params;
  const detected: DetectedTechnology[] = [];
  if (!manifest.ok) {
    return detected;
  }

  const depMap = new Map<string, string>();
  for (const pkg of manifest.dependencies.packages) {
    if (!depMap.has(pkg.name)) {
      depMap.set(pkg.name, pkg.spec);
    }
  }

  for (const rule of FRAMEWORK_RULES) {
    const versionSpec = depMap.get(rule.pkg) ?? null;
    const matchedConfigs = (rule.configHints ?? []).filter((hint) =>
      repoPaths.some((p) => p.includes(hint)),
    );
    if (versionSpec || matchedConfigs.length > 0) {
      const evidence: string[] = [];
      if (versionSpec) evidence.push(`package.json dependency "${rule.pkg}": "${versionSpec}"`);
      for (const cfg of matchedConfigs) evidence.push(`config filename match: ${cfg}`);
      detected.push({
        name: rule.name,
        category: rule.category,
        confidence: versionSpec ? "high" : "medium",
        versionSpec,
        projectRoot: manifest.projectRoot,
        evidence,
        limitations: [
          "Detected statically from manifest dependencies and filenames; configuration files were not executed.",
        ],
      });
    }
  }

  if (detected.length === 0 && manifest.dependencies.packages.length > 0) {
    detected.push({
      name: "Node.js / JavaScript",
      category: "language",
      confidence: "medium",
      versionSpec: manifest.nodeEngineSpec,
      projectRoot: manifest.projectRoot,
      evidence: ["Valid package.json with JavaScript/Node.js dependencies"],
      limitations: ["No specific framework dependency matched."],
    });
  }

  return detected;
}

export type RuntimeReadiness =
  | "READY_FOR_REVIEW"
  | "MISSING_RUNTIME_INFORMATION"
  | "MULTIPLE_RUNTIME_REQUIREMENTS"
  | "UNSUPPORTED_TOOLCHAIN"
  | "MANUAL_CONFIGURATION_REQUIRED"
  | "PARTIAL_ANALYSIS";

export interface RuntimeRequirementsReport {
  readonly readiness: RuntimeReadiness;
  readonly nodeVersions: readonly string[];
  readonly packageManager: "npm" | "pnpm" | "yarn" | "bun" | "unknown";
  readonly packageManagerSpec: string | null;
  readonly lockfilesDetected: readonly string[];
  readonly hasConflictingLockfiles: boolean;
  readonly hasDockerfile: boolean;
  readonly hasNativeIndicators: boolean;
  readonly notes: readonly string[];
}

export function detectMonorepoStructure(params: {
  readonly repoPaths: readonly string[];
  readonly rootManifest: ParsedManifestResult | null;
  readonly pnpmWorkspaceYaml?: string | null;
}): {
  readonly isMonorepo: boolean;
  readonly tools: readonly string[];
  readonly workspaceGlobs: readonly string[];
} {
  const { repoPaths, rootManifest, pnpmWorkspaceYaml } = params;
  const tools = new Set<string>();
  const globs = new Set<string>();

  if (repoPaths.includes("pnpm-workspace.yaml") || pnpmWorkspaceYaml) {
    tools.add("pnpm-workspaces");
    if (pnpmWorkspaceYaml) {
      for (const line of pnpmWorkspaceYaml.split(/\r?\n/)) {
        const m = /^\s*-\s*["']?([^"'#\s]+)["']?/.exec(line);
        if (m?.[1]) globs.add(m[1]);
      }
    }
  }
  if (rootManifest?.hasWorkspacesField) {
    tools.add("package-json-workspaces");
    for (const g of rootManifest.workspaces) globs.add(g);
  }
  if (repoPaths.includes("turbo.json")) tools.add("turborepo");
  if (repoPaths.includes("nx.json")) tools.add("nx");

  return {
    isMonorepo:
      tools.has("pnpm-workspaces") ||
      tools.has("package-json-workspaces") ||
      tools.has("turborepo") ||
      tools.has("nx"),
    tools: [...tools],
    workspaceGlobs: [...globs],
  };
}

export function analyzeRuntimeRequirements(params: {
  readonly rootManifest: ParsedManifestResult | null;
  readonly repoPaths: readonly string[];
  readonly nvmrc?: string | null;
  readonly nodeVersionFile?: string | null;
  readonly toolVersions?: string | null;
  readonly treeTruncated?: boolean;
}): RuntimeRequirementsReport {
  const { rootManifest, repoPaths, nvmrc, nodeVersionFile, toolVersions, treeTruncated } = params;
  const lockfileCandidates = [
    "pnpm-lock.yaml",
    "package-lock.json",
    "npm-shrinkwrap.json",
    "yarn.lock",
    "bun.lock",
    "bun.lockb",
  ];
  const lockfilesDetected = lockfileCandidates.filter((lf) => repoPaths.includes(lf));

  const pmSet = new Set<"npm" | "pnpm" | "yarn" | "bun">();
  if (lockfilesDetected.includes("pnpm-lock.yaml")) pmSet.add("pnpm");
  if (
    lockfilesDetected.includes("package-lock.json") ||
    lockfilesDetected.includes("npm-shrinkwrap.json")
  ) {
    pmSet.add("npm");
  }
  if (lockfilesDetected.includes("yarn.lock")) pmSet.add("yarn");
  if (lockfilesDetected.includes("bun.lock") || lockfilesDetected.includes("bun.lockb")) {
    pmSet.add("bun");
  }

  let packageManager: "npm" | "pnpm" | "yarn" | "bun" | "unknown" = "unknown";
  const pmField = rootManifest?.packageManagerField ?? null;
  if (pmField?.startsWith("pnpm@")) packageManager = "pnpm";
  else if (pmField?.startsWith("npm@")) packageManager = "npm";
  else if (pmField?.startsWith("yarn@")) packageManager = "yarn";
  else if (pmField?.startsWith("bun@")) packageManager = "bun";
  else if (pmSet.size === 1) packageManager = [...pmSet][0] ?? "unknown";

  const nodeVersions = new Set<string>();
  if (rootManifest?.nodeEngineSpec) nodeVersions.add(rootManifest.nodeEngineSpec);
  if (nvmrc?.trim()) nodeVersions.add(nvmrc.trim().slice(0, 32));
  if (nodeVersionFile?.trim()) nodeVersions.add(nodeVersionFile.trim().slice(0, 32));
  if (toolVersions) {
    const match = /^nodejs\s+([^\s#]+)/m.exec(toolVersions);
    if (match?.[1]) nodeVersions.add(match[1].slice(0, 32));
  }

  const hasConflictingLockfiles = pmSet.size > 1;
  const hasDockerfile = repoPaths.some((p) => /(?:^|\/)Dockerfile(?:\..+)?$/.test(p));
  const hasNativeIndicators = (rootManifest?.dependencies.nativeIndicators.length ?? 0) > 0;
  const notes: string[] = [];

  let readiness: RuntimeReadiness = "READY_FOR_REVIEW";
  if (treeTruncated) {
    readiness = "PARTIAL_ANALYSIS";
    notes.push("Repository tree response was truncated by GitHub; analysis may be incomplete.");
  } else if (hasConflictingLockfiles) {
    readiness = "MULTIPLE_RUNTIME_REQUIREMENTS";
    notes.push(`Multiple lockfiles detected: ${lockfilesDetected.join(", ")}.`);
  } else if (hasNativeIndicators || hasDockerfile) {
    readiness = "MANUAL_CONFIGURATION_REQUIRED";
    if (hasNativeIndicators) {
      notes.push(
        `Native addon indicators detected: ${rootManifest?.dependencies.nativeIndicators.join(", ")}.`,
      );
    }
    if (hasDockerfile) {
      notes.push("Dockerfile detected; container builds are not executed in Phase 09.");
    }
  } else if (nodeVersions.size === 0 || packageManager === "unknown") {
    readiness = "MISSING_RUNTIME_INFORMATION";
    notes.push("Explicit Node.js version or package manager specification was not found.");
  } else if (nodeVersions.size > 1) {
    readiness = "MULTIPLE_RUNTIME_REQUIREMENTS";
    notes.push("Multiple Node.js version hints disagree; verify before Phase 10 provisioning.");
  }

  return {
    readiness,
    nodeVersions: [...nodeVersions],
    packageManager,
    packageManagerSpec: pmField,
    lockfilesDetected,
    hasConflictingLockfiles,
    hasDockerfile,
    hasNativeIndicators,
    notes,
  };
}

export interface RepositoryAnalysisReport {
  readonly analysisVersion: "1.0.0";
  readonly status: "COMPLETE" | "PARTIAL_ANALYSIS" | "MISSING_METADATA";
  readonly projectRoot: string;
  readonly manifest: ParsedManifestResult | null;
  readonly technologies: readonly DetectedTechnology[];
  readonly monorepo: ReturnType<typeof detectMonorepoStructure>;
  readonly runtime: RuntimeRequirementsReport;
  readonly limitations: readonly string[];
}

export function analyzeRepositoryStatic(params: {
  readonly projectRoot: string;
  readonly repoPaths: readonly string[];
  readonly packageJsonContent?: string | null;
  readonly pnpmWorkspaceYaml?: string | null;
  readonly nvmrc?: string | null;
  readonly nodeVersionFile?: string | null;
  readonly toolVersions?: string | null;
  readonly treeTruncated?: boolean;
}): RepositoryAnalysisReport {
  const safeRoot = params.projectRoot === "." ? "." : params.projectRoot.replace(/\\/g, "/");
  const manifestPath = safeRoot === "." ? "package.json" : `${safeRoot}/package.json`;
  const manifest = params.packageJsonContent
    ? parsePackageManifestStatic({ path: manifestPath, content: params.packageJsonContent })
    : null;

  const technologies = manifest
    ? detectTechnologiesStatic({ manifest, repoPaths: params.repoPaths })
    : [];
  const monorepo = detectMonorepoStructure({
    repoPaths: params.repoPaths,
    rootManifest: manifest,
    pnpmWorkspaceYaml: params.pnpmWorkspaceYaml ?? null,
  });
  const runtime = analyzeRuntimeRequirements({
    rootManifest: manifest,
    repoPaths: params.repoPaths,
    nvmrc: params.nvmrc ?? null,
    nodeVersionFile: params.nodeVersionFile ?? null,
    toolVersions: params.toolVersions ?? null,
    treeTruncated: params.treeTruncated ?? false,
  });

  const limitations: string[] = [
    "Analysis is strictly static and read-only; no repository scripts or config files were executed.",
    "Installed node_modules disk consumption cannot be determined from GitHub repository metadata alone.",
  ];
  if (params.treeTruncated) {
    limitations.push("GitHub returned a truncated Git tree; some files were not inspected.");
  }

  let status: RepositoryAnalysisReport["status"] = "COMPLETE";
  if (!manifest) {
    status = "MISSING_METADATA";
  } else if (!manifest.ok || params.treeTruncated) {
    status = "PARTIAL_ANALYSIS";
  }

  return {
    analysisVersion: "1.0.0",
    status,
    projectRoot: safeRoot,
    manifest,
    technologies,
    monorepo,
    runtime,
    limitations,
  };
}
