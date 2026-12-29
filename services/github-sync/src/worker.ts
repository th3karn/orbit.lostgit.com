import { pathToFileURL } from "node:url";
import {
  computeBackoffDelayMs,
  describeGitHubConfigState,
  resolveGitHubAppEnv,
  type GitHubJobState,
  type GitHubJobType,
} from "@orbit/github";

export interface SyncJobDescriptor {
  readonly id: string;
  readonly jobType: GitHubJobType;
  readonly state: GitHubJobState;
  readonly attempt: number;
  readonly maxAttempts: number;
  readonly leaseExpiresAt: string | null;
}

export function planRetryDecision(
  job: SyncJobDescriptor,
  nowMs = Date.now(),
): {
  readonly nextState: "RETRY_SCHEDULED" | "DEAD_LETTER";
  readonly runAfterIso: string | null;
  readonly delayMs: number;
} {
  if (job.attempt >= job.maxAttempts) {
    return {
      nextState: "DEAD_LETTER",
      runAfterIso: null,
      delayMs: 0,
    };
  }
  const delayMs = computeBackoffDelayMs(job.attempt);
  return {
    nextState: "RETRY_SCHEDULED",
    runAfterIso: new Date(nowMs + delayMs).toISOString(),
    delayMs,
  };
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
    `  Action           : Ready to claim jobs via orbit_private.claim_github_sync_jobs(). Run with a dedicated least-privileged worker environment.\n`,
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runWorkerPreflight();
}
