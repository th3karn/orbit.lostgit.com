import { z } from "zod";

export const SELF_HOST_SCHEMA_VERSION = "0011_self_host_and_operations";
export const SELF_HOST_RELEASE = "0.1.0";
export const SELF_HOST_CONFIG_VERSION = "1.0.0";
export const BACKUP_MANIFEST_VERSION = "1.0.0";

export const SelfHostModeSchema = z.enum(["local-dev", "single-server"]);
export type SelfHostMode = z.infer<typeof SelfHostModeSchema>;

export const AuthModeSchema = z.enum(["local-supabase", "external-supabase"]);
export type AuthMode = z.infer<typeof AuthModeSchema>;

export const StorageBackendSchema = z.enum(["local-private", "s3-r2"]);
export type StorageBackend = z.infer<typeof StorageBackendSchema>;

export const ExecutionProviderSchema = z.enum([
  "disabled",
  "local-docker-fixture",
  "remote-isolated",
]);
export type ExecutionProvider = z.infer<typeof ExecutionProviderSchema>;

export const SelfHostDataClassSchema = z.enum([
  "studio-files",
  "retained-artifacts",
  "durable-snapshots",
  "dependency-cache",
  "build-cache",
  "logs",
]);
export type SelfHostDataClass = z.infer<typeof SelfHostDataClassSchema>;

export const SelfHostPortsSchema = z.object({
  proxyHttp: z.number().int().min(1).max(65535),
  proxyHttps: z.number().int().min(1).max(65535).optional(),
  web: z.number().int().min(1).max(65535),
  supabaseApi: z.number().int().min(1).max(65535),
  postgres: z.number().int().min(1).max(65535),
  supabaseStudio: z.number().int().min(1).max(65535).optional(),
  inbucket: z.number().int().min(1).max(65535).optional(),
});

export const SelfHostResourceBudgetsSchema = z.object({
  maxWorkerMemoryMiB: z.number().int().min(256).max(131072),
  maxCacheBytes: z
    .number()
    .int()
    .min(1024 * 1024),
  lowDiskWarningBytes: z
    .number()
    .int()
    .min(1024 * 1024),
  workerGracePeriodMs: z.number().int().min(500).max(300_000),
});

export const SelfHostSecretsSchema = z.object({
  operatorEnrollmentSecret: z.string().min(32),
  sessionSecret: z.string().min(32),
  postgresPassword: z.string().min(24),
  jwtSecret: z.string().min(32),
  webhookSecret: z.string().min(32),
  previewSigningSecret: z.string().min(32),
  /** Key fingerprint only — backup encryption key is stored separately from backups. */
  backupKeyId: z.string().min(8),
});
export type SelfHostSecrets = z.infer<typeof SelfHostSecretsSchema>;

export const SelfHostConfigSchema = z.object({
  configVersion: z.literal(SELF_HOST_CONFIG_VERSION),
  installationId: z.string().regex(/^[a-z0-9][a-z0-9_-]{2,48}$/),
  mode: SelfHostModeSchema,
  baseUrl: z.string().url(),
  previewOrigin: z.string().url().nullable(),
  authMode: AuthModeSchema,
  storageBackend: StorageBackendSchema,
  executionProvider: ExecutionProviderSchema,
  publicRegistrationEnabled: z.boolean(),
  untrustedExecutionEnabled: z.boolean(),
  outboundMailEnabled: z.boolean(),
  webhooksEnabled: z.boolean(),
  scheduledJobsEnabled: z.boolean(),
  workerClaimsEnabled: z.boolean(),
  dataDir: z.string().min(1),
  backupDir: z.string().min(1),
  backupKeyFile: z.string().min(1),
  ports: SelfHostPortsSchema,
  budgets: SelfHostResourceBudgetsSchema,
  externalSupabaseUrl: z.string().url().nullable(),
  externalObjectStorageEndpoint: z.string().url().nullable(),
  externalObjectStorageBucket: z.string().min(1).nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type SelfHostConfig = z.infer<typeof SelfHostConfigSchema>;

export interface StoredSelfHostConfigFile {
  readonly config: SelfHostConfig;
  readonly secrets: SelfHostSecrets;
}

export interface PortInventoryEntry {
  readonly service: string;
  readonly port: number;
  readonly bind: "127.0.0.1" | "0.0.0.0" | "private-network";
  readonly protocol: "http" | "https" | "tcp";
  readonly exposure: "public-ingress" | "loopback-only" | "private-only";
  readonly notes: string;
}

export interface VolumeInventoryEntry {
  readonly volume: string;
  readonly containerPath: string;
  readonly dataClass: SelfHostDataClass | "database" | "config";
  readonly durable: boolean;
  readonly backupMethod: string;
  readonly retention: string;
}

export const DEFAULT_PORT_INVENTORY: readonly PortInventoryEntry[] = [
  {
    service: "orbit-proxy (Caddy)",
    port: 80,
    bind: "0.0.0.0",
    protocol: "http",
    exposure: "public-ingress",
    notes: "Redirects HTTP → HTTPS in single-server mode; 8080 loopback in local-dev.",
  },
  {
    service: "orbit-proxy (Caddy)",
    port: 443,
    bind: "0.0.0.0",
    protocol: "https",
    exposure: "public-ingress",
    notes: "Automatic TLS for eligible public domains; disabled in local-dev.",
  },
  {
    service: "orbit-web (Next.js)",
    port: 3000,
    bind: "private-network",
    protocol: "http",
    exposure: "private-only",
    notes: "Reached through orbit-proxy; binds 127.0.0.1:3000 in local-dev.",
  },
  {
    service: "orbit-workspace-agent",
    port: 4101,
    bind: "private-network",
    protocol: "http",
    exposure: "private-only",
    notes: "Never exposed to the internet or browser directly.",
  },
  {
    service: "orbit-realtime-gateway",
    port: 4102,
    bind: "private-network",
    protocol: "http",
    exposure: "private-only",
    notes: "WebSocket upgrade routed strictly through orbit-proxy.",
  },
  {
    service: "orbit-build-worker",
    port: 4103,
    bind: "private-network",
    protocol: "http",
    exposure: "private-only",
    notes: "Health probe only; worker drains cleanly on SIGTERM.",
  },
  {
    service: "supabase-kong",
    port: 54321,
    bind: "127.0.0.1",
    protocol: "http",
    exposure: "loopback-only",
    notes: "Skipped when authMode=external-supabase.",
  },
  {
    service: "supabase-db (PostgreSQL 15)",
    port: 54322,
    bind: "private-network",
    protocol: "tcp",
    exposure: "private-only",
    notes: "Never published on public interfaces.",
  },
];

export const DEFAULT_VOLUME_INVENTORY: readonly VolumeInventoryEntry[] = [
  {
    volume: "orbit_postgres_data",
    containerPath: "/var/lib/postgresql/data",
    dataClass: "database",
    durable: true,
    backupMethod: "pg_dump / encrypted snapshot (quiesced)",
    retention: "30 daily / 12 monthly",
  },
  {
    volume: "orbit_object_storage",
    containerPath: "/var/lib/orbit/objects",
    dataClass: "retained-artifacts",
    durable: true,
    backupMethod: "Verified manifest + AES-256-GCM encrypted archive",
    retention: "Retained until explicit policy purge",
  },
  {
    volume: "orbit_studio_workspaces",
    containerPath: "/var/lib/orbit/workspaces",
    dataClass: "studio-files",
    durable: true,
    backupMethod: "Quiesced snapshot + SHA-256 manifest",
    retention: "Authoritative user data — never auto-evicted",
  },
  {
    volume: "orbit_dependency_cache",
    containerPath: "/var/lib/orbit/cache/deps",
    dataClass: "dependency-cache",
    durable: false,
    backupMethod: "Excluded (rebuildable from lockfiles)",
    retention: "Budget-evicted via dry-run policy",
  },
  {
    volume: "orbit_build_cache",
    containerPath: "/var/lib/orbit/cache/builds",
    dataClass: "build-cache",
    durable: false,
    backupMethod: "Excluded (rebuildable L2/L3 cache)",
    retention: "Budget-evicted via dry-run policy",
  },
  {
    volume: "orbit_proxy_data",
    containerPath: "/data",
    dataClass: "config",
    durable: true,
    backupMethod: "Re-issuable ACME certs; back up config separately",
    retention: "Managed by Caddy",
  },
];

export const SECRET_KEY_PATTERNS = [
  /secret/i,
  /password/i,
  /token/i,
  /api[_-]?key/i,
  /private[_-]?key/i,
  /service[_-]?role/i,
  /access[_-]?key/i,
  /authorization/i,
  /cookie/i,
];

export function redactSecrets(input: string, knownSecrets: readonly string[] = []): string {
  let out = input;
  for (const secret of knownSecrets) {
    if (secret && secret.length >= 6) {
      out = out.split(secret).join("[REDACTED]");
    }
  }
  out = out.replace(
    /((?:SECRET|PASSWORD|TOKEN|API_KEY|SERVICE_ROLE_KEY|ACCESS_KEY_ID|PRIVATE_KEY|COOKIE)[A-Z0-9_]*\s*[=:]\s*)([^\s"',;]+)/gi,
    "$1[REDACTED]",
  );
  out = out.replace(/(Bearer\s+)[A-Za-z0-9._-]+/gi, "$1[REDACTED]");
  out = out.replace(/(postgres(?:ql)?:\/\/[^:\s]+:)([^@\s]+)(@)/gi, "$1[REDACTED]$3");
  return out;
}

export function sanitizeConfigForDisplay(file: StoredSelfHostConfigFile) {
  return {
    config: file.config,
    secretsConfigured: {
      operatorEnrollmentSecret: file.secrets.operatorEnrollmentSecret.length > 0,
      sessionSecret: file.secrets.sessionSecret.length > 0,
      postgresPassword: file.secrets.postgresPassword.length > 0,
      jwtSecret: file.secrets.jwtSecret.length > 0,
      webhookSecret: file.secrets.webhookSecret.length > 0,
      previewSigningSecret: file.secrets.previewSigningSecret.length > 0,
      backupKeyId: file.secrets.backupKeyId,
    },
  };
}
