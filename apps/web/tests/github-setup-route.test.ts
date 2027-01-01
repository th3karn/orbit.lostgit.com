import { beforeEach, describe, expect, it, vi } from "vitest";
import type { GitHubSyncResult } from "../src/server/github/sync-service";

const mockSync = vi.fn<() => Promise<GitHubSyncResult>>();
const mockEnqueue = vi.fn(async () => ({ ok: true, queued: true, duplicate: false }));
const mockAudit = vi.fn(async () => undefined);
const mockVerifyOwnership = vi.fn();
const mockValidateState = vi.fn();
const mockGetToken = vi.fn();
const mockCookies = vi.fn();
const mockServerClient = vi.fn();
const mockAdminClient = vi.fn();

vi.mock("next/headers", () => ({
  cookies: () => mockCookies(),
}));

vi.mock("@/server/api-context", () => ({
  createRequestId: () => "req-setup-1",
  recordAuditEvent: (...args: unknown[]) => mockAudit(...(args as [])),
}));

vi.mock("@/server/github/config", () => ({
  getGitHubServerConfig: () => ({
    state: "CONFIGURED",
    appId: "6453905",
    clientId: "cid",
    clientSecret: "csecret",
    apiVersion: "2022-11-28",
  }),
}));

vi.mock("@/server/github/credentials", () => ({
  getValidGitHubUserAccessToken: (...args: unknown[]) => mockGetToken(...(args as [])),
}));

vi.mock("@/server/github/sync-service", () => ({
  syncInstallationRepositoriesForUser: () => mockSync(),
  enqueueInstallationSyncJob: (...args: unknown[]) => mockEnqueue(...(args as [])),
}));

vi.mock("@/lib/supabase/server", () => ({
  createOrbitServerClient: () => mockServerClient(),
}));

vi.mock("@/lib/supabase/admin", () => ({
  createOrbitAdminClient: () => mockAdminClient(),
}));

vi.mock("@orbit/github/server", () => ({
  hashStateNonce: (s: string) => `hash:${s}`,
  validateAndConsumeOAuthState: (...args: unknown[]) => mockValidateState(...(args as [])),
  verifyUserOwnsInstallation: (...args: unknown[]) => mockVerifyOwnership(...(args as [])),
}));

import { GET as setupGet } from "../src/app/github/setup/route";

describe("GET /github/setup sync error handling (Error 02)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCookies.mockResolvedValue({
      get: (name: string) =>
        name === "orbit_gh_oauth_state"
          ? { value: "hash:valid-state-nonce-12345" }
          : { value: "session-123" },
    });
    mockServerClient.mockResolvedValue({
      auth: {
        getUser: async () => ({ data: { user: { id: "user-1" } }, error: null }),
      },
    });
    mockAdminClient.mockReturnValue({
      rpc: async () => ({ data: null, error: null }),
      from(table: string) {
        if (table === "github_connections") {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  order: () => ({
                    limit: () => ({
                      maybeSingle: async () => ({
                        data: { id: "conn-1", connection_status: "CONNECTED" },
                        error: null,
                      }),
                    }),
                  }),
                }),
              }),
            }),
          };
        }
        if (table === "github_installations") {
          return {
            upsert: () => ({
              select: () => ({
                single: async () => ({ data: { id: "inst-row-1" }, error: null }),
              }),
            }),
          };
        }
        if (table === "github_installation_bindings") {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  is: () => ({
                    maybeSingle: async () => ({ data: null, error: null }),
                  }),
                }),
              }),
            }),
            insert: async () => ({ error: null }),
          };
        }
        throw new Error(`Unexpected table: ${table}`);
      },
    });
    mockValidateState.mockResolvedValue({
      ok: true,
      record: {
        stateHash: "hash:valid-state-nonce-12345",
        userId: "user-1",
        sessionId: "session-123",
        operation: "install_app",
        organizationId: null,
        returnTo: "/app/github/installations",
        expiresAtIso: "2030-01-01T00:00:00.000Z",
        consumedAtIso: null,
      },
    });
    mockGetToken.mockResolvedValue({ ok: true, accessToken: "ghu_super_secret" });
    mockVerifyOwnership.mockResolvedValue({
      verified: true,
      installation: {
        id: 777,
        accountGithubId: 42,
        accountLogin: "orbit-user",
        accountType: "User",
        repositorySelection: "selected",
        permissions: { metadata: "read" },
        suspendedAt: null,
      },
    });
  });

  const makeReq = () =>
    new Request(
      "https://orbit.lostgit.com/github/setup?state=valid-state-nonce-12345&installation_id=777&setup_action=install",
    );

  it("TEST 01: redirects verified + SYNC_COMPLETED without queueing retry", async () => {
    mockSync.mockResolvedValueOnce({
      ok: true,
      status: "SYNC_COMPLETED",
      discoveredCount: 5,
      persistedCount: 5,
      authorizedCount: 5,
      skippedCount: 0,
      failedCount: 0,
      revokedCount: 0,
      incomplete: false,
      hasMore: false,
      nextPage: null,
      retryable: false,
      syncRunId: "run-1",
      failureCategories: [],
      error: null,
      retryAfterSeconds: null,
      rateLimitResetAt: null,
    });

    const resp = await setupGet(makeReq());
    const loc = new URL(resp.headers.get("location")!);
    expect(loc.searchParams.get("status")).toBe("verified");
    expect(loc.searchParams.get("sync_status")).toBe("SYNC_COMPLETED");
    expect(loc.searchParams.get("persisted")).toBe("5");
    expect(loc.searchParams.get("retry_queued")).toBeNull();
    expect(mockEnqueue).not.toHaveBeenCalled();
  });

  it("TEST 02 & 22: preserves verified installation and queues retry when sync returns SYNC_FAILED", async () => {
    mockSync.mockResolvedValueOnce({
      ok: false,
      status: "SYNC_FAILED",
      discoveredCount: 0,
      persistedCount: 0,
      authorizedCount: 0,
      skippedCount: 0,
      failedCount: 0,
      revokedCount: 0,
      incomplete: true,
      hasMore: false,
      nextPage: 1,
      retryable: true,
      syncRunId: "run-2",
      failureCategories: ["PROVIDER_ERROR"],
      error: "GitHub API returned HTTP 503.",
      retryAfterSeconds: null,
      rateLimitResetAt: null,
    });

    const resp = await setupGet(makeReq());
    const loc = new URL(resp.headers.get("location")!);
    expect(loc.searchParams.get("status")).toBe("verified");
    expect(loc.searchParams.get("sync_status")).toBe("SYNC_FAILED");
    expect(loc.searchParams.get("incomplete")).toBe("1");
    expect(loc.searchParams.get("retry_queued")).toBe("1");
    expect(loc.toString()).not.toContain("ghu_super_secret");
    expect(mockEnqueue).toHaveBeenCalledTimes(1);
  });

  it("TEST 03: captures thrown sync exception instead of swallowing silently", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    mockSync.mockRejectedValueOnce(new Error("boom with token ghu_super_secret"));

    const resp = await setupGet(makeReq());
    const loc = new URL(resp.headers.get("location")!);
    expect(loc.searchParams.get("status")).toBe("verified");
    expect(loc.searchParams.get("sync_status")).toBe("SYNC_FAILED");
    expect(loc.searchParams.get("retry_queued")).toBe("1");
    expect(JSON.stringify(warnSpy.mock.calls)).not.toContain("ghu_super_secret");
    expect(mockEnqueue).toHaveBeenCalledTimes(1);
    warnSpy.mockRestore();
  });

  it("TEST 12: marks SYNC_PARTIAL and enqueues continuation page when hasMore=true", async () => {
    mockSync.mockResolvedValueOnce({
      ok: false,
      status: "SYNC_PARTIAL",
      discoveredCount: 500,
      persistedCount: 500,
      authorizedCount: 500,
      skippedCount: 0,
      failedCount: 0,
      revokedCount: 0,
      incomplete: true,
      hasMore: true,
      nextPage: 6,
      retryable: true,
      syncRunId: "run-3",
      failureCategories: ["PAGINATION_TRUNCATED"],
      error: "More pages remain.",
      retryAfterSeconds: null,
      rateLimitResetAt: null,
    });

    const resp = await setupGet(makeReq());
    const loc = new URL(resp.headers.get("location")!);
    expect(loc.searchParams.get("status")).toBe("verified");
    expect(loc.searchParams.get("sync_status")).toBe("SYNC_PARTIAL");
    expect(loc.searchParams.get("incomplete")).toBe("1");
    expect(loc.searchParams.get("retry_queued")).toBe("1");
    expect(mockEnqueue).toHaveBeenCalledWith(
      expect.objectContaining({ startPage: 6, action: "continuation" }),
    );
  });
});
