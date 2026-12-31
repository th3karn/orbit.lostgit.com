import { pathToFileURL } from "node:url";
import {
  computeBackoffDelayMs,
  describeGitHubConfigState,
  resolveGitHubAppEnv,
  sanitizeGitHubErrorText,
  type GitHubJobState,
  type GitHubJobType,
  type GitHubRateLimitSnapshot,
} from "@orbit/github";

export interface SyncJobDescriptor {
  readonly id: string;
  readonly jobType: GitHubJobType;
  readonly state: GitHubJobState;
  readonly attempt: number;
  readonly maxAttempts: number;
  readonly leaseExpiresAt: string | null;
  readonly payload?: Readonly<Record<string, unknown>>;
}

export interface RetryDecision {
  readonly nextState: "RETRY_SCHEDULED" | "DEAD_LETTER";
  readonly runAfterIso: string | null;
  readonly delayMs: number;
}

export function isLeaseExpired(leaseExpiresAt: string | null, nowMs = Date.now()): boolean {
  if (!leaseExpiresAt) return true;
  const parsed = Date.parse(leaseExpiresAt);
  return Number.isNaN(parsed) || parsed <= nowMs;
}

export function planRetryDecision(
  job: SyncJobDescriptor,
  nowMs = Date.now(),
  rateLimit?: GitHubRateLimitSnapshot,
): RetryDecision {
  if (job.attempt >= job.maxAttempts) {
    return {
      nextState: "DEAD_LETTER",
      runAfterIso: null,
      delayMs: 0,
    };
  }

  let delayMs = computeBackoffDelayMs(job.attempt);
  if (rateLimit?.retryAfterSeconds !== null && rateLimit?.retryAfterSeconds !== undefined) {
    delayMs = Math.max(delayMs, rateLimit.retryAfterSeconds * 1_000);
  } else if (rateLimit?.remaining === 0 && rateLimit.resetAt) {
    const resetMs = Date.parse(rateLimit.resetAt);
    if (!Number.isNaN(resetMs) && resetMs > nowMs) {
      delayMs = Math.max(delayMs, Math.min(resetMs - nowMs, 900_000));
    }
  }

  return {
    nextState: "RETRY_SCHEDULED",
    runAfterIso: new Date(nowMs + delayMs).toISOString(),
    delayMs,
  };
}

export interface SyncJobHandlers {
  readonly onInstallationRefresh?: (job: SyncJobDescriptor) => Promise<void>;
  readonly onRepositoryDiscovery?: (job: SyncJobDescriptor) => Promise<void>;
  readonly onRepositoryMetadataSync?: (job: SyncJobDescriptor) => Promise<void>;
  readonly onBranchRefresh?: (job: SyncJobDescriptor) => Promise<void>;
  readonly onDependencyAnalysis?: (job: SyncJobDescriptor) => Promise<void>;
  readonly onRepositoryReconciliation?: (job: SyncJobDescriptor) => Promise<void>;
  readonly onPermissionRevalidation?: (job: SyncJobDescriptor) => Promise<void>;
  readonly onAccessRevocation?: (job: SyncJobDescriptor) => Promise<void>;
  readonly onImportAnalysis?: (job: SyncJobDescriptor) => Promise<void>;
}

export interface ProcessedJobOutcome {
  readonly jobId: string;
  readonly jobType: GitHubJobType;
  readonly finalState: "COMPLETED" | "RETRY_SCHEDULED" | "DEAD_LETTER";
  readonly runAfterIso: string | null;
  readonly error: string | null;
}

/**
 * Executes a claimed sync job deterministically with sanitized error capture,
 * rate-limit aware backoff, and honest failure transitions (never returns fake COMPLETED
 * when no handler is registered for the job type).
 */
export async function processClaimedSyncJob(
  job: SyncJobDescriptor,
  handlers: SyncJobHandlers,
  nowMs = Date.now(),
): Promise<ProcessedJobOutcome> {
  const handlerMap: Readonly<
    Record<GitHubJobType, ((j: SyncJobDescriptor) => Promise<void>) | undefined>
  > = {
    INSTALLATION_REFRESH: handlers.onInstallationRefresh,
    REPOSITORY_DISCOVERY: handlers.onRepositoryDiscovery,
    REPOSITORY_METADATA_SYNC: handlers.onRepositoryMetadataSync,
    BRANCH_REFRESH: handlers.onBranchRefresh,
    DEPENDENCY_ANALYSIS: handlers.onDependencyAnalysis,
    REPOSITORY_RECONCILIATION: handlers.onRepositoryReconciliation,
    PERMISSION_REVALIDATION: handlers.onPermissionRevalidation,
    ACCESS_REVOCATION: handlers.onAccessRevocation,
    IMPORT_ANALYSIS: handlers.onImportAnalysis,
  };

  const handler = handlerMap[job.jobType];
  if (!handler) {
    const decision = planRetryDecision(job, nowMs);
    return {
      jobId: job.id,
      jobType: job.jobType,
      finalState: decision.nextState,
      runAfterIso: decision.runAfterIso,
      error: `No sync handler registered for job type ${job.jobType}.`,
    };
  }

  try {
    await handler(job);
    return {
      jobId: job.id,
      jobType: job.jobType,
      finalState: "COMPLETED",
      runAfterIso: null,
      error: null,
    };
  } catch (err) {
    const rateLimit =
      typeof err === "object" && err !== null && "rateLimit" in err
        ? (err as { rateLimit?: GitHubRateLimitSnapshot }).rateLimit
        : undefined;
    const decision = planRetryDecision(job, nowMs, rateLimit);
    return {
      jobId: job.id,
      jobType: job.jobType,
      finalState: decision.nextState,
      runAfterIso: decision.runAfterIso,
      error: sanitizeGitHubErrorText(
        err instanceof Error ? err.message : "Sync job execution failed.",
      ),
    };
  }
}

export function runWorkerPreflight(): void {
  const config = resolveGitHubAppEnv(process.env);
  const supabaseConfigured = Boolean(
    process.env["NEXT_PUBLIC_SUPABASE_URL"] && process.env["SUPABASE_SECRET_KEY"],
  );

  process.stdout.write(
    `Orbit GitHub Sync Worker Preflight\n` +
      `  GitHub App State : ${config.state}\n` +
      `  Supabase Admin   : ${supabaseConfigured ? "CONFIGURED" : "NOT_CONFIGURED"}\n` +
      `  API Version      : ${config.apiVersion}\n`,
  );

  if (config.state !== "CONFIGURED" || !supabaseConfigured) {
    process.stdout.write(
      `  Action           : Exiting cleanly (no work polled). ${describeGitHubConfigState(config.state)}\n`,
    );
    return;
  }

  process.stdout.write(
    `  Action           : Ready to claim jobs via orbit_private.claim_github_sync_jobs(). Worker deployment & live credentials still required for background execution.\n`,
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runWorkerPreflight();
}
