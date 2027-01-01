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

export interface FencedSyncQueueStore {
  claimJobs(params: {
    readonly workerId: string;
    readonly limit: number;
    readonly leaseSeconds: number;
  }): Promise<readonly SyncJobDescriptor[]>;
  completeJob(params: {
    readonly jobId: string;
    readonly workerId: string;
    readonly attempt: number;
  }): Promise<boolean>;
  failJob(params: {
    readonly jobId: string;
    readonly workerId: string;
    readonly attempt: number;
    readonly nextState: "RETRY_SCHEDULED" | "DEAD_LETTER";
    readonly runAfterIso: string | null;
    readonly error: string;
  }): Promise<boolean>;
  heartbeat?(params: {
    readonly workerId: string;
    readonly processed: number;
    readonly failed: number;
  }): Promise<void>;
}

export interface WorkerBatchResult {
  readonly workerId: string;
  readonly claimed: number;
  readonly completed: number;
  readonly retried: number;
  readonly deadLettered: number;
  readonly staleRejected: number;
  readonly outcomes: readonly ProcessedJobOutcome[];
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

/**
 * Cloudflare-compatible bounded batch consumer using fenced DB transitions so a worker
 * that lost its lease can never overwrite a newer worker's result.
 */
export async function runWorkerBatch(params: {
  readonly workerId: string;
  readonly store: FencedSyncQueueStore;
  readonly handlers: SyncJobHandlers;
  readonly batchSize?: number;
  readonly leaseSeconds?: number;
  readonly nowMs?: number;
}): Promise<WorkerBatchResult> {
  const limit = Math.max(1, Math.min(params.batchSize ?? 10, 25));
  const leaseSeconds = Math.max(15, Math.min(params.leaseSeconds ?? 120, 300));
  const claimedJobs = await params.store.claimJobs({
    workerId: params.workerId,
    limit,
    leaseSeconds,
  });

  let completed = 0;
  let retried = 0;
  let deadLettered = 0;
  let staleRejected = 0;
  const outcomes: ProcessedJobOutcome[] = [];

  for (const job of claimedJobs) {
    const outcome = await processClaimedSyncJob(job, params.handlers, params.nowMs);
    outcomes.push(outcome);

    if (outcome.finalState === "COMPLETED") {
      const ok = await params.store.completeJob({
        jobId: job.id,
        workerId: params.workerId,
        attempt: job.attempt,
      });
      if (ok) completed++;
      else staleRejected++;
    } else {
      const ok = await params.store.failJob({
        jobId: job.id,
        workerId: params.workerId,
        attempt: job.attempt,
        nextState: outcome.finalState,
        runAfterIso: outcome.runAfterIso,
        error: outcome.error ?? "Sync job failed.",
      });
      if (!ok) {
        staleRejected++;
      } else if (outcome.finalState === "DEAD_LETTER") {
        deadLettered++;
      } else {
        retried++;
      }
    }
  }

  if (params.store.heartbeat) {
    await params.store.heartbeat({
      workerId: params.workerId,
      processed: completed,
      failed: retried + deadLettered,
    });
  }

  return {
    workerId: params.workerId,
    claimed: claimedJobs.length,
    completed,
    retried,
    deadLettered,
    staleRejected,
    outcomes,
  };
}

/**
 * Creates a service-role PostgREST store backed by Migration 0017 fenced RPCs.
 * Compatible with Cloudflare Workers scheduled triggers (zero long-running processes).
 */
export function createPostgrestSyncQueueStore(params: {
  readonly supabaseUrl: string;
  readonly serviceKey: string;
  readonly fetchImpl?: typeof fetch;
}): FencedSyncQueueStore {
  const fetchFn = params.fetchImpl ?? globalThis.fetch;
  const base = params.supabaseUrl.replace(/\/+$/, "");
  const isJwt = params.serviceKey.startsWith("eyJ") && params.serviceKey.split(".").length === 3;

  async function callRpc<T>(name: string, body: Record<string, unknown>): Promise<T> {
    const headers: Record<string, string> = {
      apikey: params.serviceKey,
      "Content-Type": "application/json",
    };
    if (isJwt) {
      headers["Authorization"] = `Bearer ${params.serviceKey}`;
    }
    const resp = await fetchFn(`${base}/rest/v1/rpc/${name}`, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    });
    if (!resp.ok) {
      throw new Error(`Sync queue RPC ${name} failed with HTTP ${resp.status}.`);
    }
    return (await resp.json()) as T;
  }

  return {
    async claimJobs({ workerId, limit, leaseSeconds }) {
      const data = await callRpc<SyncJobDescriptor[]>("orbit_github_claim_sync_jobs", {
        p_worker_id: workerId,
        p_limit: limit,
        p_lease_seconds: leaseSeconds,
      });
      return Array.isArray(data) ? data : [];
    },
    async completeJob({ jobId, workerId, attempt }) {
      const data = await callRpc<boolean>("orbit_github_complete_sync_job", {
        p_job_id: jobId,
        p_worker_id: workerId,
        p_attempt: attempt,
      });
      return data === true;
    },
    async failJob({ jobId, workerId, attempt, nextState, runAfterIso, error }) {
      const data = await callRpc<boolean>("orbit_github_fail_sync_job", {
        p_job_id: jobId,
        p_worker_id: workerId,
        p_attempt: attempt,
        p_next_state: nextState,
        p_run_after: runAfterIso,
        p_last_error: error,
      });
      return data === true;
    },
    async heartbeat({ workerId, processed, failed }) {
      await callRpc<unknown>("orbit_github_heartbeat_worker", {
        p_worker_id: workerId,
        p_jobs_processed: processed,
        p_jobs_failed: failed,
      });
    },
  };
}

export function runWorkerPreflight(): void {
  const config = resolveGitHubAppEnv(process.env);
  const supabaseConfigured = Boolean(
    process.env["NEXT_PUBLIC_SUPABASE_URL"] &&
    (process.env["SUPABASE_SECRET_KEY"] || process.env["SUPABASE_SERVICE_ROLE_KEY"]),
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
    `  Action           : Ready to claim jobs via public.orbit_github_claim_sync_jobs() (fenced Migration 0017 RPCs).\n`,
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runWorkerPreflight();
}
