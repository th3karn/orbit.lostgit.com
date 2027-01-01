import { describe, expect, it, vi } from "vitest";
import {
  isLeaseExpired,
  planRetryDecision,
  processClaimedSyncJob,
  runWorkerBatch,
  type FencedSyncQueueStore,
  type SyncJobDescriptor,
} from "../src/worker.js";

const baseJob: SyncJobDescriptor = {
  id: "job-1",
  jobType: "BRANCH_REFRESH",
  state: "CLAIMED",
  attempt: 1,
  maxAttempts: 3,
  leaseExpiresAt: "2030-01-01T00:00:00.000Z",
};

describe("@orbit/github-sync worker retry, lease, rate-limit & handler safety", () => {
  it("detects expired or missing leases accurately", () => {
    expect(isLeaseExpired(null, 1_000)).toBe(true);
    expect(isLeaseExpired("not-a-date", 1_000)).toBe(true);
    expect(isLeaseExpired(new Date(500).toISOString(), 1_000)).toBe(true);
    expect(isLeaseExpired(new Date(5_000).toISOString(), 1_000)).toBe(false);
  });

  it("applies rate-limit retry-after / reset backoff and dead-letters at maxAttempts", () => {
    const now = Date.parse("2026-01-01T00:00:00.000Z");
    const rl = planRetryDecision(baseJob, now, {
      limit: 5000,
      remaining: 0,
      resetAt: new Date(now + 60_000).toISOString(),
      retryAfterSeconds: 45,
      resource: "core",
    });
    expect(rl.nextState).toBe("RETRY_SCHEDULED");
    expect(rl.delayMs).toBeGreaterThanOrEqual(45_000);

    const dead = planRetryDecision({ ...baseJob, attempt: 3, maxAttempts: 3 }, now);
    expect(dead.nextState).toBe("DEAD_LETTER");
    expect(dead.runAfterIso).toBeNull();
  });

  it("dispatches registered handlers, refuses fake completion for unregistered types, and redacts secrets", async () => {
    const onBranchRefresh = vi.fn(async () => undefined);
    const ok = await processClaimedSyncJob(baseJob, { onBranchRefresh });
    expect(ok.finalState).toBe("COMPLETED");
    expect(onBranchRefresh).toHaveBeenCalledTimes(1);

    const missing = await processClaimedSyncJob(
      { ...baseJob, jobType: "ACCESS_REVOCATION" },
      { onBranchRefresh },
    );
    expect(missing.finalState).toBe("RETRY_SCHEDULED");
    expect(missing.error).toContain("ACCESS_REVOCATION");

    const leaked = await processClaimedSyncJob(baseJob, {
      async onBranchRefresh() {
        throw new Error("GitHub API failed with token ghp_SuperSecretTokenValue123456");
      },
    });
    expect(leaked.finalState).toBe("RETRY_SCHEDULED");
    expect(leaked.error).not.toContain("ghp_SuperSecret");
    expect(leaked.error).toContain("REDACTED");
  });

  it("processes a fenced batch, counts stale lease rejections, and sends worker heartbeat", async () => {
    const completeJob = vi
      .fn<FencedSyncQueueStore["completeJob"]>()
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false); // simulated lease loss
    const failJob = vi.fn<FencedSyncQueueStore["failJob"]>().mockResolvedValueOnce(true);
    const heartbeat = vi.fn(async () => undefined);

    const store: FencedSyncQueueStore = {
      claimJobs: vi.fn(async () => [
        { ...baseJob, id: "j-ok", attempt: 1 },
        { ...baseJob, id: "j-stale", attempt: 1 },
        { ...baseJob, id: "j-dead", attempt: 3, maxAttempts: 3, jobType: "ACCESS_REVOCATION" },
      ]),
      completeJob,
      failJob,
      heartbeat,
    };

    const result = await runWorkerBatch({
      workerId: "cf-cron-1",
      store,
      handlers: {
        onBranchRefresh: vi.fn(async () => undefined),
      },
    });

    expect(result.claimed).toBe(3);
    expect(result.completed).toBe(1);
    expect(result.staleRejected).toBe(1);
    expect(result.deadLettered).toBe(1);
    expect(result.retried).toBe(0);
    expect(heartbeat).toHaveBeenCalledWith({
      workerId: "cf-cron-1",
      processed: 1,
      failed: 1,
    });
  });
});
