import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@orbit/database";
import {
  normalizeRepoRelativePath,
  parseRateLimitHeaders,
  sanitizeGitHubErrorText,
} from "@orbit/github";
import { analyzeRepositoryStatic } from "@orbit/repository-analysis";

const DEFAULT_API_VERSION = "2022-11-28";
const DEFAULT_REQUEST_TIMEOUT_MS = 10_000;
const DEFAULT_MAX_PAGES_PER_BATCH = 5;
const HARD_MAX_PAGES_PER_BATCH = 10;
const PAGE_SIZE = 100;
const MAX_MANIFEST_BYTES = 512 * 1024; // 512 KiB per manifest fetch
const USER_REPO_ACCESS_TTL_MS = 24 * 60 * 60 * 1000;

export const SUPPORTED_MANIFEST_FILES = [
  "package.json",
  "package-lock.json",
  "pnpm-lock.yaml",
  "pnpm-workspace.yaml",
  "yarn.lock",
  "bun.lock",
  "Cargo.toml",
  "Cargo.lock",
  "requirements.txt",
  "pyproject.toml",
] as const;

export type GitHubSyncStatus =
  | "SYNC_COMPLETED"
  | "SYNC_PARTIAL"
  | "SYNC_FAILED"
  | "SYNC_QUEUED"
  | "REAUTHORIZATION_REQUIRED"
  | "RATE_LIMITED"
  | "ACCESS_REVOKED";

export type GitHubSyncFailureCategory =
  | "NETWORK_TIMEOUT"
  | "NETWORK_ERROR"
  | "MALFORMED_RESPONSE"
  | "RATE_LIMITED"
  | "REAUTHORIZATION_REQUIRED"
  | "INSTALLATION_NOT_FOUND"
  | "INSTALLATION_SUSPENDED"
  | "ACCESS_REVOKED"
  | "PROVIDER_ERROR"
  | "VALIDATION_ERROR"
  | "DB_REPO_UPSERT_FAILED"
  | "DB_REPO_MISSING_ROW"
  | "DB_INSTALLATION_MAPPING_FAILED"
  | "DB_USER_ACCESS_FAILED"
  | "DB_SYNC_RUN_FAILED"
  | "DB_REVOCATION_FAILED"
  | "DB_UNAVAILABLE"
  | "PAGINATION_TRUNCATED";

export interface GitHubRepoSummary {
  readonly id: number;
  readonly name: string;
  readonly full_name: string;
  readonly private: boolean;
  readonly description: string | null;
  readonly default_branch: string;
  readonly language: string | null;
  readonly html_url: string;
  readonly size: number | null;
  readonly archived: boolean;
  readonly disabled: boolean;
  readonly fork: boolean;
  readonly pushed_at: string | null;
  readonly updated_at: string | null;
  readonly owner: { readonly login: string; readonly type: "User" | "Organization" };
}

export interface GitHubSyncResult {
  readonly ok: boolean;
  readonly status: GitHubSyncStatus;
  readonly discoveredCount: number;
  readonly persistedCount: number;
  readonly authorizedCount: number;
  readonly skippedCount: number;
  readonly failedCount: number;
  readonly revokedCount: number;
  readonly incomplete: boolean;
  readonly hasMore: boolean;
  readonly nextPage: number | null;
  readonly retryable: boolean;
  readonly syncRunId: string | null;
  readonly failureCategories: readonly GitHubSyncFailureCategory[];
  readonly error: string | null;
  readonly retryAfterSeconds: number | null;
  readonly rateLimitResetAt: string | null;
}

interface ProviderErrorClassification {
  readonly category: GitHubSyncFailureCategory;
  readonly status: GitHubSyncStatus;
  readonly retryable: boolean;
  readonly message: string;
  readonly retryAfterSeconds: number | null;
  readonly rateLimitResetAt: string | null;
}

function headersToRecord(headers: Headers): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {};
  headers.forEach((value, key) => {
    out[key.toLowerCase()] = value;
  });
  return out;
}

function hasNextLink(linkHeader: string | null): boolean {
  if (!linkHeader) return false;
  return /<[^>]+>\s*;\s*rel\s*=\s*"?next"?/i.test(linkHeader);
}

function isValidRepoSummary(candidate: unknown): candidate is GitHubRepoSummary {
  if (!candidate || typeof candidate !== "object") return false;
  const r = candidate as Record<string, unknown>;
  const owner = r["owner"] as Record<string, unknown> | undefined;
  return (
    typeof r["id"] === "number" &&
    Number.isSafeInteger(r["id"]) &&
    r["id"] > 0 &&
    typeof r["name"] === "string" &&
    r["name"].length > 0 &&
    typeof r["full_name"] === "string" &&
    r["full_name"].length > 0 &&
    typeof r["html_url"] === "string" &&
    r["html_url"].length > 0 &&
    Boolean(owner) &&
    typeof owner?.["login"] === "string" &&
    owner["login"].length > 0
  );
}

function classifyHttpFailure(statusCode: number, headers: Headers): ProviderErrorClassification {
  const rl = parseRateLimitHeaders(headersToRecord(headers));

  if (statusCode === 401) {
    return {
      category: "REAUTHORIZATION_REQUIRED",
      status: "REAUTHORIZATION_REQUIRED",
      retryable: false,
      message: "GitHub authorization expired or was revoked. Reconnect your GitHub account.",
      retryAfterSeconds: null,
      rateLimitResetAt: rl.resetAt,
    };
  }

  if (
    statusCode === 429 ||
    (statusCode === 403 && (rl.remaining === 0 || rl.retryAfterSeconds !== null))
  ) {
    return {
      category: "RATE_LIMITED",
      status: "RATE_LIMITED",
      retryable: true,
      message: "GitHub API rate limit reached. Synchronization will retry after cooldown.",
      retryAfterSeconds: rl.retryAfterSeconds,
      rateLimitResetAt: rl.resetAt,
    };
  }

  if (statusCode === 403) {
    return {
      category: "ACCESS_REVOKED",
      status: "ACCESS_REVOKED",
      retryable: false,
      message:
        "GitHub denied access to this installation or its repositories. Verify App permissions.",
      retryAfterSeconds: null,
      rateLimitResetAt: rl.resetAt,
    };
  }

  if (statusCode === 404) {
    return {
      category: "INSTALLATION_NOT_FOUND",
      status: "ACCESS_REVOKED",
      retryable: false,
      message: "GitHub installation was not found or is no longer accessible.",
      retryAfterSeconds: null,
      rateLimitResetAt: rl.resetAt,
    };
  }

  if (statusCode === 409 || statusCode === 422) {
    return {
      category: "PROVIDER_ERROR",
      status: "SYNC_FAILED",
      retryable: false,
      message: `GitHub rejected repository discovery (HTTP ${statusCode}).`,
      retryAfterSeconds: null,
      rateLimitResetAt: rl.resetAt,
    };
  }

  const retryable = statusCode >= 500 && statusCode <= 504;
  return {
    category: "PROVIDER_ERROR",
    status: "SYNC_FAILED",
    retryable,
    message: `GitHub repository discovery returned HTTP ${statusCode}.`,
    retryAfterSeconds: rl.retryAfterSeconds,
    rateLimitResetAt: rl.resetAt,
  };
}

function classifyFetchException(err: unknown): ProviderErrorClassification {
  const isAbort =
    (err instanceof DOMException && err.name === "AbortError") ||
    (err instanceof Error && err.name === "AbortError");
  if (isAbort) {
    return {
      category: "NETWORK_TIMEOUT",
      status: "SYNC_FAILED",
      retryable: true,
      message: "Timed out while contacting GitHub API.",
      retryAfterSeconds: null,
      rateLimitResetAt: null,
    };
  }
  return {
    category: "NETWORK_ERROR",
    status: "SYNC_FAILED",
    retryable: true,
    message: sanitizeGitHubErrorText(
      err instanceof Error ? "Network error while contacting GitHub API." : "Network error.",
    ),
    retryAfterSeconds: null,
    rateLimitResetAt: null,
  };
}

async function fetchWithTimeout(
  fetchFn: typeof fetch,
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort();
  }, timeoutMs);
  try {
    return await fetchFn(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function addCategory(set: Set<GitHubSyncFailureCategory>, category: GitHubSyncFailureCategory) {
  set.add(category);
}

function emitSanitizedSyncLog(params: {
  readonly requestId: string | undefined;
  readonly installationRowId: string;
  readonly status: GitHubSyncStatus;
  readonly discoveredCount: number;
  readonly persistedCount: number;
  readonly authorizedCount: number;
  readonly failedCount: number;
  readonly skippedCount: number;
  readonly incomplete: boolean;
  readonly hasMore: boolean;
  readonly failureCategories: readonly GitHubSyncFailureCategory[];
}): void {
  // Never log tokens, SQL errors, connection strings, or private repository names.
  console.warn(
    "[orbit][github-sync]",
    JSON.stringify({
      requestId: params.requestId ?? null,
      installationId: params.installationRowId,
      status: params.status,
      discoveredCount: params.discoveredCount,
      persistedCount: params.persistedCount,
      authorizedCount: params.authorizedCount,
      failedCount: params.failedCount,
      skippedCount: params.skippedCount,
      incomplete: params.incomplete,
      hasMore: params.hasMore,
      failureCategories: params.failureCategories,
    }),
  );
}

function toDbSyncRunStatus(
  status: GitHubSyncStatus,
): "COMPLETED" | "COMPLETED_WITH_WARNINGS" | "FAILED" {
  if (status === "SYNC_COMPLETED") return "COMPLETED";
  if (status === "SYNC_PARTIAL" || status === "SYNC_QUEUED") return "COMPLETED_WITH_WARNINGS";
  return "FAILED";
}

/**
 * Fetches paginated repositories accessible to the authenticated user within an installation
 * and persists repository metadata + installation mapping + user-level visibility atomically
 * per prerequisite order. Zero silent failures; bounded per invocation for Worker safety.
 *
 * - Never creates installation/user mappings if the prerequisite repository upsert fails.
 * - Never creates user access grants if the prerequisite installation mapping fails.
 * - Never revokes existing access when discovery is incomplete, paginated past maxPages, or failed.
 * - Never reports SYNC_COMPLETED when any failure, truncation, or skip occurred.
 */
export async function syncInstallationRepositoriesForUser(params: {
  readonly admin: SupabaseClient<Database>;
  readonly userId: string;
  readonly installationRowId: string;
  readonly githubInstallationId: number;
  readonly userAccessToken: string;
  readonly organizationId?: string | null;
  readonly apiVersion?: string;
  readonly startPage?: number;
  readonly maxPages?: number;
  readonly requestTimeoutMs?: number;
  readonly requestId?: string;
  readonly fetchImpl?: typeof fetch;
}): Promise<GitHubSyncResult> {
  const fetchFn = params.fetchImpl ?? globalThis.fetch;
  const startPage = Math.max(1, Math.floor(params.startPage ?? 1));
  const maxPages = Math.max(
    1,
    Math.min(Math.floor(params.maxPages ?? DEFAULT_MAX_PAGES_PER_BATCH), HARD_MAX_PAGES_PER_BATCH),
  );
  const endPage = startPage + maxPages - 1;
  const timeoutMs = Math.max(
    500,
    Math.min(params.requestTimeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS, 25_000),
  );
  const apiVersion = params.apiVersion ?? DEFAULT_API_VERSION;

  const categories = new Set<GitHubSyncFailureCategory>();
  const discoveredById = new Map<number, GitHubRepoSummary>();
  let skippedCount = 0;
  let hasMore = false;
  let nextPage: number | null = null;
  let providerFailure: ProviderErrorClassification | null = null;
  let syncRunId: string | null = null;
  const nowIso = new Date().toISOString();

  // Record RUNNING sync run row (non-fatal to discovery, but surfaced as DB_SYNC_RUN_FAILED if unavailable).
  try {
    const { data: runRow, error: runErr } = await params.admin
      .from("github_sync_runs" as never)
      .insert({
        installation_id: params.installationRowId,
        job_type: "REPOSITORY_DISCOVERY",
        status: "RUNNING",
        warnings: [],
        started_at: nowIso,
      } as never)
      .select("id")
      .single();

    if (runErr || !runRow || typeof (runRow as Record<string, unknown>)["id"] !== "string") {
      addCategory(categories, "DB_SYNC_RUN_FAILED");
    } else {
      syncRunId = String((runRow as Record<string, unknown>)["id"]);
    }
  } catch {
    addCategory(categories, "DB_SYNC_RUN_FAILED");
  }

  // Phase 1: Bounded paginated discovery from GitHub API.
  for (let page = startPage; page <= endPage; page++) {
    let resp: Response;
    try {
      resp = await fetchWithTimeout(
        fetchFn,
        `https://api.github.com/user/installations/${params.githubInstallationId}/repositories?per_page=${PAGE_SIZE}&page=${page}`,
        {
          method: "GET",
          headers: {
            Accept: "application/vnd.github+json",
            Authorization: `Bearer ${params.userAccessToken}`,
            "X-GitHub-Api-Version": apiVersion,
            "User-Agent": "orbit-lostgit",
          },
        },
        timeoutMs,
      );
    } catch (err) {
      providerFailure = classifyFetchException(err);
      addCategory(categories, providerFailure.category);
      if (discoveredById.size > 0) {
        hasMore = true;
        nextPage = page;
      }
      break;
    }

    if (!resp.ok) {
      providerFailure = classifyHttpFailure(resp.status, resp.headers);
      addCategory(categories, providerFailure.category);
      if (discoveredById.size > 0 && providerFailure.retryable) {
        hasMore = true;
        nextPage = page;
      }
      break;
    }

    let json: unknown;
    try {
      json = await resp.json();
    } catch {
      providerFailure = {
        category: "MALFORMED_RESPONSE",
        status: "SYNC_FAILED",
        retryable: true,
        message: "GitHub returned a malformed repository list response.",
        retryAfterSeconds: null,
        rateLimitResetAt: null,
      };
      addCategory(categories, "MALFORMED_RESPONSE");
      if (discoveredById.size > 0) {
        hasMore = true;
        nextPage = page;
      }
      break;
    }

    if (!json || typeof json !== "object") {
      providerFailure = {
        category: "MALFORMED_RESPONSE",
        status: "SYNC_FAILED",
        retryable: true,
        message: "GitHub returned an invalid repository list payload.",
        retryAfterSeconds: null,
        rateLimitResetAt: null,
      };
      addCategory(categories, "MALFORMED_RESPONSE");
      if (discoveredById.size > 0) {
        hasMore = true;
        nextPage = page;
      }
      break;
    }

    const payload = json as { total_count?: unknown; repositories?: unknown };
    if (!Array.isArray(payload.repositories)) {
      providerFailure = {
        category: "MALFORMED_RESPONSE",
        status: "SYNC_FAILED",
        retryable: true,
        message: "GitHub response did not contain a repositories array.",
        retryAfterSeconds: null,
        rateLimitResetAt: null,
      };
      addCategory(categories, "MALFORMED_RESPONSE");
      if (discoveredById.size > 0) {
        hasMore = true;
        nextPage = page;
      }
      break;
    }

    const items = payload.repositories;
    let addedUniqueOnPage = 0;
    for (const item of items) {
      if (!isValidRepoSummary(item)) {
        skippedCount++;
        addCategory(categories, "MALFORMED_RESPONSE");
        continue;
      }
      if (!discoveredById.has(item.id)) {
        discoveredById.set(item.id, item);
        addedUniqueOnPage++;
      }
    }

    const totalCount =
      typeof payload.total_count === "number" && Number.isFinite(payload.total_count)
        ? payload.total_count
        : null;
    const linkSaysNext = hasNextLink(resp.headers.get("link"));
    const reachedEnd =
      items.length === 0 ||
      items.length < PAGE_SIZE ||
      (totalCount !== null && page * PAGE_SIZE >= totalCount && !linkSaysNext);

    if (reachedEnd) {
      hasMore = false;
      nextPage = null;
      break;
    }

    // Prevent infinite loops if provider repeats an identical full page.
    if (addedUniqueOnPage === 0) {
      hasMore = true;
      nextPage = page + 1;
      addCategory(categories, "PAGINATION_TRUNCATED");
      break;
    }

    if (page === endPage) {
      hasMore = true;
      nextPage = endPage + 1;
      addCategory(categories, "PAGINATION_TRUNCATED");
      break;
    }
  }

  // Phase 2: Persist each unique discovered repository with strict prerequisite checks.
  const discovered = [...discoveredById.values()];
  const persistNowIso = new Date().toISOString();
  const expiresAtIso = new Date(Date.now() + USER_REPO_ACCESS_TTL_MS).toISOString();
  const activeRepoIds = new Set<string>();
  let persistedCount = 0;
  let authorizedCount = 0;
  let failedCount = 0;

  for (const repo of discovered) {
    try {
      const { data: upserted, error: repoErr } = await params.admin
        .from("github_repositories" as never)
        .upsert(
          {
            github_repository_id: repo.id,
            installation_id: params.installationRowId,
            owner_login: repo.owner.login,
            owner_type: repo.owner.type === "Organization" ? "Organization" : "User",
            name: repo.name,
            full_name: repo.full_name,
            visibility: repo.private ? "private" : "public",
            description: repo.description,
            default_branch: repo.default_branch || "main",
            primary_language: repo.language,
            html_url: repo.html_url,
            provider_size_kb: repo.size,
            is_archived: Boolean(repo.archived),
            is_disabled: Boolean(repo.disabled),
            is_fork: Boolean(repo.fork),
            pushed_at: repo.pushed_at,
            provider_updated_at: repo.updated_at,
            connection_status: "ACTIVE",
            updated_at: persistNowIso,
          } as never,
          { onConflict: "github_repository_id" },
        )
        .select("id")
        .single();

      if (repoErr) {
        addCategory(categories, "DB_REPO_UPSERT_FAILED");
        failedCount++;
        continue;
      }

      const repoRowId =
        upserted && typeof (upserted as Record<string, unknown>)["id"] === "string"
          ? String((upserted as Record<string, unknown>)["id"])
          : "";
      if (!repoRowId) {
        addCategory(categories, "DB_REPO_MISSING_ROW");
        failedCount++;
        continue;
      }

      // Prerequisite #2: installation-repository mapping MUST succeed before user visibility grant.
      const { error: instMapErr } = await params.admin
        .from("github_installation_repositories" as never)
        .upsert(
          {
            installation_id: params.installationRowId,
            repository_id: repoRowId,
            access_status: "SELECTED",
            updated_at: persistNowIso,
          } as never,
          { onConflict: "installation_id,repository_id" },
        );

      if (instMapErr) {
        addCategory(categories, "DB_INSTALLATION_MAPPING_FAILED");
        failedCount++;
        continue;
      }

      // Prerequisite #3: user-level repository visibility grant.
      const { error: accessErr } = await params.admin
        .from("github_user_repository_access" as never)
        .upsert(
          {
            user_id: params.userId,
            repository_id: repoRowId,
            installation_id: params.installationRowId,
            status: "ACTIVE",
            permission_level: "read",
            verified_at: persistNowIso,
            expires_at: expiresAtIso,
            updated_at: persistNowIso,
          } as never,
          { onConflict: "user_id,repository_id" },
        );

      if (accessErr) {
        addCategory(categories, "DB_USER_ACCESS_FAILED");
        failedCount++;
        continue;
      }

      activeRepoIds.add(repoRowId);
      persistedCount++;
      authorizedCount++;
    } catch {
      addCategory(categories, "DB_UNAVAILABLE");
      failedCount++;
    }
  }

  // Phase 3: Revoke removed repository access ONLY after a complete, clean, page-1 discovery.
  let revokedCount = 0;
  const canSafelyReconcileRevocations =
    startPage === 1 &&
    !hasMore &&
    providerFailure === null &&
    failedCount === 0 &&
    skippedCount === 0;

  if (canSafelyReconcileRevocations) {
    try {
      const { data: existingAccess, error: listErr } = await params.admin
        .from("github_user_repository_access" as never)
        .select("repository_id")
        .eq("user_id", params.userId)
        .eq("installation_id", params.installationRowId)
        .eq("status", "ACTIVE");

      if (listErr) {
        addCategory(categories, "DB_REVOCATION_FAILED");
      } else if (Array.isArray(existingAccess)) {
        const toRevoke = existingAccess
          .map((row) => String((row as Record<string, unknown>)["repository_id"] ?? ""))
          .filter((repoId) => repoId.length > 0 && !activeRepoIds.has(repoId));

        if (toRevoke.length > 0) {
          const { error: revokeErr } = await params.admin
            .from("github_user_repository_access" as never)
            .update({ status: "REVOKED", updated_at: persistNowIso } as never)
            .eq("user_id", params.userId)
            .eq("installation_id", params.installationRowId)
            .in("repository_id", toRevoke);

          if (revokeErr) {
            addCategory(categories, "DB_REVOCATION_FAILED");
          } else {
            revokedCount = toRevoke.length;
          }
        }
      }
    } catch {
      addCategory(categories, "DB_REVOCATION_FAILED");
    }
  }

  const incomplete = hasMore || providerFailure !== null;
  const failureCategories = [...categories];

  // Determine exact status — never report SYNC_COMPLETED after partial failure, skips, or truncation.
  let status: GitHubSyncStatus;
  let errorMessage: string | null = null;
  let retryable = false;

  const hasHardNonRetryableProvider =
    providerFailure !== null &&
    (providerFailure.status === "REAUTHORIZATION_REQUIRED" ||
      providerFailure.status === "ACCESS_REVOKED");

  if (hasHardNonRetryableProvider && providerFailure && authorizedCount === 0) {
    status = providerFailure.status;
    errorMessage = providerFailure.message;
    retryable = false;
  } else if (providerFailure?.status === "RATE_LIMITED" && authorizedCount === 0) {
    status = "RATE_LIMITED";
    errorMessage = providerFailure.message;
    retryable = true;
  } else if (
    failedCount === 0 &&
    skippedCount === 0 &&
    !incomplete &&
    failureCategories.length === 0
  ) {
    status = "SYNC_COMPLETED";
    errorMessage = null;
    retryable = false;
  } else if (
    authorizedCount > 0 ||
    (hasMore && providerFailure === null && discovered.length > 0)
  ) {
    status = "SYNC_PARTIAL";
    retryable = !hasHardNonRetryableProvider;
    errorMessage = providerFailure
      ? providerFailure.message
      : hasMore
        ? `Synchronized ${authorizedCount} repositories from this batch; additional pages remain.`
        : `Synchronized ${authorizedCount} of ${discovered.length} repositories; ${failedCount} failed${skippedCount > 0 ? `, ${skippedCount} skipped` : ""}.`;
  } else {
    status = "SYNC_FAILED";
    retryable =
      providerFailure !== null
        ? providerFailure.retryable
        : failureCategories.some((c) =>
            [
              "DB_REPO_UPSERT_FAILED",
              "DB_REPO_MISSING_ROW",
              "DB_INSTALLATION_MAPPING_FAILED",
              "DB_USER_ACCESS_FAILED",
              "DB_SYNC_RUN_FAILED",
              "DB_REVOCATION_FAILED",
              "DB_UNAVAILABLE",
              "NETWORK_TIMEOUT",
              "NETWORK_ERROR",
              "MALFORMED_RESPONSE",
              "RATE_LIMITED",
              "PAGINATION_TRUNCATED",
            ].includes(c),
          );
    errorMessage =
      providerFailure?.message ??
      (failedCount > 0
        ? `Failed to persist ${failedCount} discovered ${failedCount === 1 ? "repository" : "repositories"}.`
        : "Repository synchronization did not complete.");
  }

  // Finalize durable sync run record (sanitized categories only — zero repo names/tokens/SQL).
  if (syncRunId) {
    try {
      const { error: finishErr } = await params.admin
        .from("github_sync_runs" as never)
        .update({
          status: toDbSyncRunStatus(status),
          warnings: failureCategories,
          finished_at: new Date().toISOString(),
        } as never)
        .eq("id", syncRunId);
      if (finishErr) {
        addCategory(categories, "DB_SYNC_RUN_FAILED");
      }
    } catch {
      addCategory(categories, "DB_SYNC_RUN_FAILED");
    }
  }

  const finalCategories = [...categories];
  const finalStatus: GitHubSyncStatus =
    status === "SYNC_COMPLETED" && finalCategories.length > 0 ? "SYNC_PARTIAL" : status;
  const finalOk = finalStatus === "SYNC_COMPLETED";

  // Append sanitized integration event record (never leaks private repo names or credentials).
  try {
    await params.admin.from("github_integration_events" as never).insert({
      user_id: params.userId,
      organization_id: params.organizationId ?? null,
      installation_id: params.installationRowId,
      repository_id: null,
      event_type: `GITHUB_SYNC_${finalStatus}`,
      summary:
        `Repository sync ${finalStatus}: discovered=${discovered.length}, persisted=${persistedCount}, failed=${failedCount}, skipped=${skippedCount}, hasMore=${hasMore}.`.slice(
          0,
          500,
        ),
      metadata: {
        status: finalStatus,
        discoveredCount: discovered.length,
        persistedCount,
        authorizedCount,
        failedCount,
        skippedCount,
        revokedCount,
        incomplete,
        hasMore,
        nextPage,
        retryable,
        failureCategories: finalCategories,
        requestId: params.requestId ?? null,
      },
    } as never);
  } catch {
    // Non-fatal: event log failure does not invalidate already-verified repo rows,
    // but we log a sanitized warning so ops can detect audit lag.
    console.warn(
      "[orbit][github-sync] integration event insert failed",
      JSON.stringify({
        installationId: params.installationRowId,
        requestId: params.requestId ?? null,
      }),
    );
  }

  if (!finalOk) {
    emitSanitizedSyncLog({
      requestId: params.requestId,
      installationRowId: params.installationRowId,
      status: finalStatus,
      discoveredCount: discovered.length,
      persistedCount,
      authorizedCount,
      failedCount,
      skippedCount,
      incomplete,
      hasMore,
      failureCategories: finalCategories,
    });
  }

  return {
    ok: finalOk,
    status: finalStatus,
    discoveredCount: discovered.length,
    persistedCount,
    authorizedCount,
    skippedCount,
    failedCount,
    revokedCount,
    incomplete,
    hasMore,
    nextPage,
    retryable: finalOk ? false : retryable,
    syncRunId,
    failureCategories: finalCategories,
    error: finalOk ? null : (errorMessage ?? "Repository synchronization was incomplete."),
    retryAfterSeconds: providerFailure?.retryAfterSeconds ?? null,
    rateLimitResetAt: providerFailure?.rateLimitResetAt ?? null,
  };
}

/**
 * Enqueues a durable, deduplicated installation repository discovery / continuation job
 * via Migration 0017's active-dedup RPC (`orbit_github_enqueue_webhook`).
 */
export async function enqueueInstallationSyncJob(params: {
  readonly admin: SupabaseClient<Database>;
  readonly installationRowId: string;
  readonly githubInstallationId: number;
  readonly startPage?: number;
  readonly action: "initial_sync" | "continuation" | "manual_retry";
  readonly requestId: string;
}): Promise<{
  readonly ok: boolean;
  readonly queued: boolean;
  readonly duplicate: boolean;
}> {
  const startPage = Math.max(1, Math.floor(params.startPage ?? 1));
  const dedupKey = `install_sync:${params.installationRowId}:page:${startPage}`;
  const deliveryId =
    `sync-${params.action}-${params.installationRowId}-p${startPage}-${params.requestId}`.slice(
      0,
      128,
    );

  try {
    const { data, error } = await params.admin.rpc("orbit_github_enqueue_webhook", {
      p_delivery_id: deliveryId,
      p_event_name: "installation_repositories",
      p_action: params.action,
      p_installation_id: params.githubInstallationId,
      p_repository_id: null,
      p_job_type: "REPOSITORY_DISCOVERY",
      p_dedup_key: dedupKey,
    });

    if (error || (data !== "inserted" && data !== "duplicate")) {
      return { ok: false, queued: false, duplicate: false };
    }
    return {
      ok: true,
      queued: data === "inserted",
      duplicate: data === "duplicate",
    };
  } catch {
    return { ok: false, queued: false, duplicate: false };
  }
}

/**
 * Fetches supported manifest files at a pinned commit SHA (read-only, zero code execution)
 * and runs static analysis via @orbit/repository-analysis.
 */
export async function fetchAndAnalyzeRepoManifests(params: {
  readonly fullName: string;
  readonly ref: string;
  readonly projectRoot: string;
  readonly accessToken: string;
  readonly apiVersion?: string;
  readonly requestTimeoutMs?: number;
  readonly fetchImpl?: typeof fetch;
}): Promise<{
  readonly ok: boolean;
  readonly manifestsFound: string[];
  readonly report: ReturnType<typeof analyzeRepositoryStatic> | null;
  readonly error: string | null;
}> {
  const safeRoot = normalizeRepoRelativePath(params.projectRoot);
  if (safeRoot === null) {
    return {
      ok: false,
      manifestsFound: [],
      report: null,
      error: "Invalid projectRoot path.",
    };
  }

  const fetchFn = params.fetchImpl ?? globalThis.fetch;
  const apiVersion = params.apiVersion ?? DEFAULT_API_VERSION;
  const timeoutMs = Math.max(
    500,
    Math.min(params.requestTimeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS, 25_000),
  );
  const manifests: Array<{ path: string; content: string }> = [];
  const manifestPaths: string[] = [];

  for (const fileName of SUPPORTED_MANIFEST_FILES) {
    const targetPath = safeRoot === "." ? fileName : `${safeRoot}/${fileName}`;
    const url = `https://api.github.com/repos/${params.fullName}/contents/${targetPath}?ref=${encodeURIComponent(params.ref)}`;
    let resp: Response;
    try {
      resp = await fetchWithTimeout(
        fetchFn,
        url,
        {
          method: "GET",
          headers: {
            Accept: "application/vnd.github+json",
            Authorization: `Bearer ${params.accessToken}`,
            "X-GitHub-Api-Version": apiVersion,
            "User-Agent": "orbit-lostgit",
          },
        },
        timeoutMs,
      );
    } catch (err) {
      const classified = classifyFetchException(err);
      return {
        ok: false,
        manifestsFound: manifestPaths,
        report: null,
        error: classified.message,
      };
    }
    if (resp.status === 404) continue;
    if (!resp.ok) {
      return {
        ok: false,
        manifestsFound: manifestPaths,
        report: null,
        error: `GitHub contents API returned HTTP ${resp.status} for ${fileName}.`,
      };
    }

    const json = (await resp.json()) as {
      type?: string;
      size?: number;
      encoding?: string;
      content?: string;
    };
    if (json.type !== "file" || typeof json.content !== "string") continue;
    if (typeof json.size === "number" && json.size > MAX_MANIFEST_BYTES) continue;
    if (json.encoding === "base64") {
      const decoded = Buffer.from(json.content.replace(/\s+/g, ""), "base64").toString("utf8");
      if (Buffer.byteLength(decoded, "utf8") > MAX_MANIFEST_BYTES) continue;
      manifests.push({ path: targetPath, content: decoded });
      manifestPaths.push(targetPath);
    }
  }

  const pkgManifest = manifests.find((m) => m.path.endsWith("package.json"))?.content ?? null;
  const workspaceYaml =
    manifests.find((m) => m.path.endsWith("pnpm-workspace.yaml"))?.content ?? null;

  const report = analyzeRepositoryStatic({
    projectRoot: safeRoot,
    repoPaths: manifestPaths,
    packageJsonContent: pkgManifest,
    pnpmWorkspaceYaml: workspaceYaml,
  });

  return { ok: true, manifestsFound: manifestPaths, report, error: null };
}
