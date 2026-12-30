import {
  OrbitConfigSchema,
  type InactivityThresholds,
  type MaintenancePolicyConfig,
  type OrbitConfig,
  type PerformanceProfile,
  type StorageArtifactCategory,
} from "@orbit/types";

export const ORBIT_BRAND = {
  name: "Orbit",
  organization: "LostGit Solutions",
  tagline: "Install once. Build everywhere.",
  domain: "https://orbit.lostgit.com",
  version: "0.6.0",
  phase: "free-beta",
} as const;

export const ORBIT_EXCLUDED_DISCOVERY_DIRS = [
  "node_modules",
  ".git",
  ".next",
  ".turbo",
  "dist",
  "build",
  "coverage",
  ".cache",
  ".parcel-cache",
  ".pnpm-store",
  "target",
  ".venv",
  "vendor",
] as const;

export interface StorageTargetSpec {
  readonly name: string;
  readonly category: StorageArtifactCategory;
  readonly regenerable: boolean;
  readonly description: string;
}

export const ORBIT_STORAGE_TARGETS: readonly StorageTargetSpec[] = [
  {
    name: "node_modules",
    category: "dependencies",
    regenerable: true,
    description: "Installed JavaScript and TypeScript package dependencies",
  },
  {
    name: ".next",
    category: "cache",
    regenerable: true,
    description: "Next.js build artifacts and incremental compilation cache",
  },
  {
    name: ".turbo",
    category: "cache",
    regenerable: true,
    description: "Turborepo task execution cache",
  },
  {
    name: ".cache",
    category: "cache",
    regenerable: true,
    description: "Generic tooling and bundler cache directory",
  },
  {
    name: ".parcel-cache",
    category: "cache",
    regenerable: true,
    description: "Parcel bundler compilation cache",
  },
  {
    name: ".vite",
    category: "cache",
    regenerable: true,
    description: "Vite dependency pre-bundling cache",
  },
  {
    name: "coverage",
    category: "cache",
    regenerable: true,
    description: "Test runner coverage output",
  },
  {
    name: "dist",
    category: "build",
    regenerable: true,
    description: "Compiled package or application distribution output",
  },
  {
    name: "build",
    category: "build",
    regenerable: true,
    description: "Build output directory",
  },
] as const;

export const PROJECT_MARKER_FILES = [
  "package.json",
  "package-lock.json",
  "npm-shrinkwrap.json",
  "yarn.lock",
  "pnpm-lock.yaml",
  "pnpm-workspace.yaml",
  "bun.lock",
  "bun.lockb",
] as const;

export const LOCKFILE_NAMES = [
  "pnpm-lock.yaml",
  "package-lock.json",
  "npm-shrinkwrap.json",
  "yarn.lock",
  "bun.lock",
  "bun.lockb",
] as const;

export const DEFAULT_INACTIVITY_THRESHOLDS: InactivityThresholds = {
  activeMaxDays: 7,
  recentMaxDays: 30,
  potentiallyInactiveMaxDays: 60,
  inactiveMaxDays: 90,
};

export interface PerformanceProfileLimits {
  readonly traversalConcurrency: number;
  readonly metadataConcurrency: number;
  readonly hashingConcurrency: number;
  readonly verificationConcurrency: number;
  readonly batchWriteSize: number;
}

export const PERFORMANCE_PROFILES: Record<PerformanceProfile, PerformanceProfileLimits> = {
  "low-resource": {
    traversalConcurrency: 4,
    metadataConcurrency: 4,
    hashingConcurrency: 2,
    verificationConcurrency: 1,
    batchWriteSize: 100,
  },
  balanced: {
    traversalConcurrency: 8,
    metadataConcurrency: 8,
    hashingConcurrency: 4,
    verificationConcurrency: 2,
    batchWriteSize: 250,
  },
  "high-throughput": {
    traversalConcurrency: 16,
    metadataConcurrency: 16,
    hashingConcurrency: 8,
    verificationConcurrency: 4,
    batchWriteSize: 500,
  },
};

export const SENSITIVE_FILENAME_PATTERNS: readonly RegExp[] = [
  /^\.env(?:\..+)?$/i,
  /^\.npmrc$/i,
  /^\.yarnrc(?:\.yml)?$/i,
  /\.pem$/i,
  /\.key$/i,
  /\.p12$/i,
  /id_(rsa|ed25519|ecdsa)/i,
  /credentials/i,
  /secrets?\.(json|ya?ml|toml)$/i,
];

export const DEFAULT_ORBIT_CONFIG: OrbitConfig = OrbitConfigSchema.parse({});

export const MAX_MANIFEST_BYTES = 5 * 1024 * 1024; // 5 MiB guard against oversized JSON manifests

export function resolveOrbitConfig(input?: Partial<OrbitConfig>): OrbitConfig {
  return OrbitConfigSchema.parse(input ?? {});
}

export const PROTECTED_PROJECT_DIR_NAMES = new Set<string>([
  ".git",
  ".github",
  "src",
  "app",
  "pages",
  "public",
  "assets",
  "components",
  "lib",
  "server",
  "api",
  "migrations",
  "prisma",
  "supabase",
  "uploads",
  "storage",
  "database",
  "backups",
  "certificates",
  "keys",
  "patches",
]);

export const PROTECTED_PROJECT_FILES = new Set<string>([
  "package.json",
  "package-lock.json",
  "npm-shrinkwrap.json",
  "pnpm-lock.yaml",
  "pnpm-workspace.yaml",
  "yarn.lock",
  "bun.lock",
  "bun.lockb",
  ".npmrc",
  ".yarnrc",
  ".yarnrc.yml",
  ".gitignore",
  ".env",
]);

export const PROTECTED_DATABASE_EXTENSIONS: readonly RegExp[] = [
  /\.sqlite$/i,
  /\.sqlite3$/i,
  /\.db$/i,
  /\.sql$/i,
  /\.dump$/i,
  /\.pfx$/i,
  /\.p12$/i,
  /\.crt$/i,
  /\.cer$/i,
  /\.pem$/i,
  /\.key$/i,
];

export const DEFAULT_MAINTENANCE_POLICY: MaintenancePolicyConfig = {
  policyId: "default",
  name: "Default Safe Storage Policy",
  defaultStrategy: "same-volume-quarantine",
  quarantineRetentionDays: 14,
  inactivityMinDays: 60,
  eligibleCacheDirectories: [
    ".next/cache",
    ".turbo",
    ".parcel-cache",
    ".vite",
    "node_modules/.cache",
  ],
  protectedPaths: [],
  requireLockfileForDependencyCleanup: true,
  requireTrustedScriptsPrompt: true,
  scheduleEnabled: false,
  scheduleInterval: "disabled",
  notifyOnLargeCaches: true,
  updatedAt: "2026-01-01T00:00:00.000Z",
};

export function normalizePathKey(targetPath: string): string {
  const normalized = targetPath.replace(/[\\/]+$/, "") || targetPath;
  const isWindowsStyle = /^[A-Za-z]:[\\/]/.test(normalized) || normalized.includes("\\");
  return isWindowsStyle ? normalized.replace(/\//g, "\\").toLowerCase() : normalized;
}
