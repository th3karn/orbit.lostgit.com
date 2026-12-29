import { z } from "zod";

export const GITHUB_CONNECTION_STATUSES = [
  "PENDING",
  "CONNECTED",
  "REAUTHORIZATION_REQUIRED",
  "SUSPENDED",
  "REVOKED",
  "DISCONNECTED",
  "FAILED",
] as const;

export const GITHUB_INSTALLATION_STATUSES = ["PENDING", "ACTIVE", "SUSPENDED", "DELETED"] as const;

export const GITHUB_JOB_TYPES = [
  "INSTALLATION_REFRESH",
  "REPOSITORY_DISCOVERY",
  "REPOSITORY_METADATA_SYNC",
  "BRANCH_REFRESH",
  "DEPENDENCY_ANALYSIS",
  "REPOSITORY_RECONCILIATION",
  "PERMISSION_REVALIDATION",
  "ACCESS_REVOCATION",
  "IMPORT_ANALYSIS",
] as const;

export const GITHUB_JOB_STATES = [
  "QUEUED",
  "CLAIMED",
  "RUNNING",
  "COMPLETED",
  "COMPLETED_WITH_WARNINGS",
  "FAILED",
  "RETRY_SCHEDULED",
  "CANCELLED",
  "DEAD_LETTER",
] as const;

export type GitHubJobType = (typeof GITHUB_JOB_TYPES)[number];
export type GitHubJobState = (typeof GITHUB_JOB_STATES)[number];

/**
 * Lossless decimal-string GitHub numeric ID (avoids JS Number precision issues for >2^53 IDs).
 */
export const GitHubExternalIdSchema = z
  .string()
  .regex(/^\d{1,20}$/, "GitHub external identifier must be a decimal integer string");

export const GitHubRepositoryFilterSchema = z.object({
  search: z.string().trim().max(120).optional(),
  installationId: z.string().uuid().optional(),
  organizationId: z.string().uuid().optional(),
  visibility: z.enum(["all", "public", "private"]).default("all"),
  language: z.string().trim().max(64).optional(),
  archived: z.enum(["all", "active", "archived"]).default("all"),
  imported: z.enum(["all", "imported", "not_imported"]).default("all"),
  sort: z.enum(["updated", "name", "pushed"]).default("updated"),
  page: z.coerce.number().int().min(1).max(200).default(1),
  perPage: z.coerce.number().int().min(1).max(100).default(30),
});

export const ConnectGitHubSchema = z.object({
  organizationId: z.string().uuid().nullable().optional(),
  operation: z.enum(["connect_account", "install_app", "reauthorize"]).default("connect_account"),
  returnTo: z.string().optional(),
});

export const ImportPreviewSchema = z.object({
  repositoryId: z.string().uuid(),
  branch: z.string().trim().min(1).max(255),
  projectRoot: z.string().trim().max(300).default("."),
});

export const ImportRepositorySchema = z.object({
  repositoryId: z.string().uuid(),
  workspaceId: z.string().uuid(),
  organizationId: z.string().uuid().nullable().optional(),
  branch: z.string().trim().min(1).max(255),
  commitSha: z.string().regex(/^[0-9a-f]{40}$/i, "Commit SHA must be a 40-character hex digest"),
  projectRoot: z.string().trim().max(300).default("."),
  idempotencyKey: z.string().trim().min(8).max(128),
  syncEnabled: z.boolean().default(true),
  approved: z.literal(true, { message: "Explicit approval is required for metadata import." }),
});

export const TriggerSyncSchema = z.object({
  jobType: z
    .enum([
      "REPOSITORY_METADATA_SYNC",
      "BRANCH_REFRESH",
      "DEPENDENCY_ANALYSIS",
      "REPOSITORY_RECONCILIATION",
    ])
    .default("REPOSITORY_METADATA_SYNC"),
});

/**
 * Phase 10 Handoff Contract — intentionally contains ZERO credentials or executable commands.
 */
export const CloudRepositorySourceSchema = z.object({
  orbitProjectId: z.string().uuid(),
  tenantId: z.string().uuid(),
  provider: z.literal("github"),
  githubRepositoryId: GitHubExternalIdSchema,
  installationRefId: z.string().uuid(),
  selectedBranch: z.string().min(1).max(255),
  immutableCommitSha: z.string().regex(/^[0-9a-f]{40}$/i),
  projectRoot: z.string().min(1).max(300),
  workspaceStructure: z.enum(["single-project", "monorepo", "unknown"]),
  detectedFramework: z.string().nullable(),
  packageManager: z.enum(["npm", "pnpm", "yarn", "bun", "unknown"]),
  runtimeNodeVersion: z.string().nullable(),
  analysisStatus: z.enum(["COMPLETE", "PARTIAL_ANALYSIS", "UNSUPPORTED", "MISSING_METADATA"]),
  analysisVersion: z.string().min(1),
  accessVerifiedAt: z.string().datetime(),
});

export type CloudRepositorySource = z.infer<typeof CloudRepositorySourceSchema>;

export interface FutureCloudSourceProvider {
  readonly kind: "planned-phase-10";
  describeStatus(): string;
}

export function createPlannedCloudSourceBoundary(): FutureCloudSourceProvider {
  return {
    kind: "planned-phase-10",
    describeStatus() {
      return "Cloud checkout, dependency restoration, and isolated runtime provisioning are planned for Phase 10 and require fresh authorization per execution.";
    },
  };
}

export interface GitHubRateLimitSnapshot {
  readonly limit: number | null;
  readonly remaining: number | null;
  readonly resetAt: string | null;
  readonly retryAfterSeconds: number | null;
  readonly resource: string;
}

export function parseRateLimitHeaders(
  headers: Readonly<Record<string, string | undefined>>,
): GitHubRateLimitSnapshot {
  const limitRaw = Number(headers["x-ratelimit-limit"]);
  const remainingRaw = Number(headers["x-ratelimit-remaining"]);
  const resetRaw = Number(headers["x-ratelimit-reset"]);
  const retryAfterRaw = Number(headers["retry-after"]);

  return {
    limit: Number.isFinite(limitRaw) && limitRaw > 0 ? limitRaw : null,
    remaining: Number.isFinite(remainingRaw) && remainingRaw >= 0 ? remainingRaw : null,
    resetAt:
      Number.isFinite(resetRaw) && resetRaw > 0 ? new Date(resetRaw * 1000).toISOString() : null,
    retryAfterSeconds: Number.isFinite(retryAfterRaw) && retryAfterRaw >= 0 ? retryAfterRaw : null,
    resource: headers["x-ratelimit-resource"] ?? "core",
  };
}

export function buildScopedCacheKey(parts: {
  readonly tenantId: string;
  readonly installationId: string;
  readonly repositoryId: string;
  readonly visibilityScope: "user" | "org";
  readonly commitSha: string;
  readonly analysisVersion: string;
  readonly permissionState: string;
}): string {
  return [
    "gh",
    parts.tenantId,
    parts.installationId,
    parts.repositoryId,
    parts.visibilityScope,
    parts.commitSha,
    parts.analysisVersion,
    parts.permissionState,
  ].join(":");
}

export function computeBackoffDelayMs(attempt: number, baseMs = 5_000, maxMs = 300_000): number {
  const exp = Math.min(maxMs, baseMs * 2 ** Math.max(0, attempt - 1));
  const jitter = Math.floor(Math.random() * Math.min(1_000, exp * 0.25));
  return Math.min(maxMs, exp + jitter);
}

/**
 * Normalizes a GitHub repository-relative path and rejects traversal or control characters.
 */
export function normalizeRepoRelativePath(raw: string | undefined | null): string | null {
  if (!raw || raw.trim() === "" || raw.trim() === ".") {
    return ".";
  }
  const normalized = raw.replace(/\\/g, "/").replace(/^\/+/, "").replace(/\/+$/, "");
  if (normalized.includes("\0") || normalized.includes("\n") || normalized.includes("\r")) {
    return null;
  }
  const segments = normalized.split("/");
  if (segments.some((s) => s === "" || s === "." || s === "..")) {
    return null;
  }
  return segments.join("/");
}
