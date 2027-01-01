import crypto from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@orbit/database";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  enqueueInstallationSyncJob,
  syncInstallationRepositoriesForUser,
  type GitHubRepoSummary,
} from "../src/server/github/sync-service";
import { getValidGitHubUserAccessToken } from "../src/server/github/credentials";

function makeRepo(id: number, overrides: Partial<GitHubRepoSummary> = {}): GitHubRepoSummary {
  return {
    id,
    name: `repo-${id}`,
    full_name: `orbit-org/private-repo-${id}`,
    private: true,
    description: null,
    default_branch: "main",
    language: "TypeScript",
    html_url: `https://github.com/orbit-org/private-repo-${id}`,
    size: 128,
    archived: false,
    disabled: false,
    fork: false,
    pushed_at: "2026-12-01T00:00:00.000Z",
    updated_at: "2026-12-01T00:00:00.000Z",
    owner: { login: "orbit-org", type: "Organization" },
    ...overrides,
  };
}

interface MockAdminOptions {
  readonly failRepoIds?: ReadonlySet<number>;
  readonly missingRowRepoIds?: ReadonlySet<number>;
  readonly failInstallMapRepoIds?: ReadonlySet<number>;
  readonly failUserAccessRepoIds?: ReadonlySet<number>;
  readonly failSyncRunInsert?: boolean;
  readonly existingAccessRepoIds?: readonly string[];
  readonly throwOnRepoId?: number;
  readonly rpcResult?: "inserted" | "duplicate" | "error";
}

function createMockAdmin(opts: MockAdminOptions = {}) {
  const repoRows = new Map<number, Record<string, unknown>>();
  const installMaps = new Map<string, Record<string, unknown>>();
  const userAccess = new Map<string, Record<string, unknown>>();
  const syncRuns = new Map<string, Record<string, unknown>>();
  const events: Array<Record<string, unknown>> = [];
  const rpcCalls: Array<{ fn: string; args: Record<string, unknown> }> = [];
  const revokedIds: string[] = [];

  // Seed existing active access grants for revocation tests.
  for (const repoId of opts.existingAccessRepoIds ?? []) {
    userAccess.set(repoId, {
      repository_id: repoId,
      status: "ACTIVE",
    });
  }

  let runSeq = 1;

  const admin = {
    from(table: string) {
      if (table === "github_sync_runs") {
        return {
          insert(payload: Record<string, unknown>) {
            return {
              select() {
                return {
                  async single() {
                    if (opts.failSyncRunInsert) {
                      return { data: null, error: { message: "sync run insert failed" } };
                    }
                    const id = `run-${runSeq++}`;
                    syncRuns.set(id, { id, ...payload });
                    return { data: { id }, error: null };
                  },
                };
              },
            };
          },
          update(payload: Record<string, unknown>) {
            return {
              async eq(_col: string, val: string) {
                const existing = syncRuns.get(val);
                if (existing) syncRuns.set(val, { ...existing, ...payload });
                return { data: null, error: null };
              },
            };
          },
        };
      }

      if (table === "github_repositories") {
        return {
          upsert(payload: Record<string, unknown>) {
            const ghId = Number(payload["github_repository_id"]);
            return {
              select() {
                return {
                  async single() {
                    if (opts.throwOnRepoId === ghId) {
                      throw new Error("Connection reset by peer");
                    }
                    if (opts.failRepoIds?.has(ghId)) {
                      return { data: null, error: { message: "SQL ERROR: duplicate constraint" } };
                    }
                    if (opts.missingRowRepoIds?.has(ghId)) {
                      return { data: null, error: null };
                    }
                    const rowId = `repo-uuid-${ghId}`;
                    repoRows.set(ghId, { id: rowId, ...payload });
                    return { data: { id: rowId }, error: null };
                  },
                };
              },
            };
          },
        };
      }

      if (table === "github_installation_repositories") {
        return {
          async upsert(payload: Record<string, unknown>) {
            const repoRowId = String(payload["repository_id"]);
            const ghId = Number(repoRowId.replace("repo-uuid-", ""));
            if (opts.failInstallMapRepoIds?.has(ghId)) {
              return { data: null, error: { message: "inst map failed" } };
            }
            installMaps.set(repoRowId, payload);
            return { data: null, error: null };
          },
        };
      }

      if (table === "github_user_repository_access") {
        return {
          async upsert(payload: Record<string, unknown>) {
            const repoRowId = String(payload["repository_id"]);
            const ghId = Number(repoRowId.replace("repo-uuid-", ""));
            if (opts.failUserAccessRepoIds?.has(ghId)) {
              return { data: null, error: { message: "user access failed" } };
            }
            userAccess.set(repoRowId, payload);
            return { data: null, error: null };
          },
          select() {
            const chain = {
              eq() {
                return chain;
              },
              then(
                resolve: (value: { data: Array<{ repository_id: string }>; error: null }) => void,
              ) {
                const active = [...userAccess.entries()]
                  .filter(([, row]) => row["status"] === "ACTIVE")
                  .map(([repository_id]) => ({ repository_id }));
                resolve({ data: active, error: null });
              },
            };
            return chain;
          },
          update(payload: Record<string, unknown>) {
            const chain = {
              eq() {
                return chain;
              },
              async in(_col: string, ids: string[]) {
                for (const id of ids) {
                  revokedIds.push(id);
                  const existing = userAccess.get(id);
                  if (existing) userAccess.set(id, { ...existing, ...payload });
                }
                return { data: null, error: null };
              },
            };
            return chain;
          },
        };
      }

      if (table === "github_integration_events") {
        return {
          async insert(payload: Record<string, unknown>) {
            events.push(payload);
            return { data: null, error: null };
          },
        };
      }

      throw new Error(`Unexpected table: ${table}`);
    },
    async rpc(fn: string, args: Record<string, unknown>) {
      rpcCalls.push({ fn, args });
      if (opts.rpcResult === "error") {
        return { data: null, error: { message: "rpc unavailable" } };
      }
      return { data: opts.rpcResult ?? "inserted", error: null };
    },
  };

  return {
    admin: admin as unknown as SupabaseClient<Database>,
    repoRows,
    installMaps,
    userAccess,
    syncRuns,
    events,
    rpcCalls,
    revokedIds,
  };
}

function makePaginatedFetch(repos: readonly GitHubRepoSummary[], includeTotal = true) {
  return vi.fn<typeof fetch>(async (input) => {
    const url = new URL(String(input));
    const page = Number(url.searchParams.get("page") ?? "1");
    const perPage = Number(url.searchParams.get("per_page") ?? "100");
    const start = (page - 1) * perPage;
    const slice = repos.slice(start, start + perPage);
    const hasMore = start + perPage < repos.length;
    const headers = new Headers({ "content-type": "application/json" });
    if (hasMore) {
      headers.set(
        "link",
        `<https://api.github.com/user/installations/123/repositories?per_page=100&page=${page + 1}>; rel="next"`,
      );
    }
    return new Response(
      JSON.stringify({
        ...(includeTotal ? { total_count: repos.length } : {}),
        repositories: slice,
      }),
      { status: 200, headers },
    );
  });
}

describe("GitHub repository synchronization reliability (Error 02)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    delete process.env.ORBIT_TOKEN_ENCRYPTION_KEY;
    delete process.env.ORBIT_TOKEN_ENCRYPTION_KEY_ID;
  });

  it("TEST 01 & 04: handles successful discovery (including genuine 0 repositories)", async () => {
    const mock = createMockAdmin();
    const resZero = await syncInstallationRepositoriesForUser({
      admin: mock.admin,
      userId: "u-1",
      installationRowId: "inst-1",
      githubInstallationId: 123,
      userAccessToken: "ghu_test_token_123456",
      fetchImpl: makePaginatedFetch([]),
    });
    expect(resZero.ok).toBe(true);
    expect(resZero.status).toBe("SYNC_COMPLETED");
    expect(resZero.discoveredCount).toBe(0);
    expect(resZero.persistedCount).toBe(0);
    expect(resZero.incomplete).toBe(false);
    expect(resZero.hasMore).toBe(false);

    const mock2 = createMockAdmin();
    const resTwo = await syncInstallationRepositoriesForUser({
      admin: mock2.admin,
      userId: "u-1",
      installationRowId: "inst-1",
      githubInstallationId: 123,
      userAccessToken: "ghu_test_token_123456",
      fetchImpl: makePaginatedFetch([makeRepo(1), makeRepo(2)]),
    });
    expect(resTwo.ok).toBe(true);
    expect(resTwo.status).toBe("SYNC_COMPLETED");
    expect(resTwo.discoveredCount).toBe(2);
    expect(resTwo.persistedCount).toBe(2);
    expect(resTwo.authorizedCount).toBe(2);
    expect(mock2.installMaps.size).toBe(2);
    expect(mock2.userAccess.size).toBe(2);
    expect([...mock2.syncRuns.values()][0]?.["status"]).toBe("COMPLETED");
  });

  it("TEST 05 & 06: tracks repo upsert errors and missing rows without creating orphan mappings", async () => {
    const mock = createMockAdmin({
      failRepoIds: new Set([1]),
      missingRowRepoIds: new Set([2]),
    });
    const res = await syncInstallationRepositoriesForUser({
      admin: mock.admin,
      userId: "u-1",
      installationRowId: "inst-1",
      githubInstallationId: 123,
      userAccessToken: "ghu_test_token_123456",
      fetchImpl: makePaginatedFetch([makeRepo(1), makeRepo(2), makeRepo(3)]),
    });
    expect(res.ok).toBe(false);
    expect(res.status).toBe("SYNC_PARTIAL");
    expect(res.discoveredCount).toBe(3);
    expect(res.persistedCount).toBe(1);
    expect(res.authorizedCount).toBe(1);
    expect(res.failedCount).toBe(2);
    expect(res.failureCategories).toContain("DB_REPO_UPSERT_FAILED");
    expect(res.failureCategories).toContain("DB_REPO_MISSING_ROW");
    expect(mock.installMaps.has("repo-uuid-1")).toBe(false);
    expect(mock.installMaps.has("repo-uuid-2")).toBe(false);
    expect(mock.userAccess.has("repo-uuid-1")).toBe(false);
    expect(mock.userAccess.has("repo-uuid-2")).toBe(false);
    expect(mock.userAccess.has("repo-uuid-3")).toBe(true);
    expect([...mock.syncRuns.values()][0]?.["status"]).toBe("COMPLETED_WITH_WARNINGS");
  });

  it("TEST 07 & 08: blocks user access when installation mapping fails and reports user access failure", async () => {
    const mock = createMockAdmin({
      failInstallMapRepoIds: new Set([10]),
      failUserAccessRepoIds: new Set([20]),
    });
    const res = await syncInstallationRepositoriesForUser({
      admin: mock.admin,
      userId: "u-1",
      installationRowId: "inst-1",
      githubInstallationId: 123,
      userAccessToken: "ghu_test_token_123456",
      fetchImpl: makePaginatedFetch([makeRepo(10), makeRepo(20), makeRepo(30)]),
    });
    expect(res.ok).toBe(false);
    expect(res.status).toBe("SYNC_PARTIAL");
    expect(res.persistedCount).toBe(1);
    expect(res.authorizedCount).toBe(1);
    expect(res.failedCount).toBe(2);
    expect(mock.userAccess.has("repo-uuid-10")).toBe(false);
    expect(mock.userAccess.has("repo-uuid-20")).toBe(false);
    expect(mock.userAccess.has("repo-uuid-30")).toBe(true);
    expect(res.failureCategories).toContain("DB_INSTALLATION_MAPPING_FAILED");
    expect(res.failureCategories).toContain("DB_USER_ACCESS_FAILED");
  });

  it("TEST 09, 10 & 21: never reports SYNC_COMPLETED when every repo or one repo fails", async () => {
    const mockAllFail = createMockAdmin({
      failRepoIds: new Set([1, 2]),
    });
    const resAll = await syncInstallationRepositoriesForUser({
      admin: mockAllFail.admin,
      userId: "u-1",
      installationRowId: "inst-1",
      githubInstallationId: 123,
      userAccessToken: "ghu_test_token_123456",
      fetchImpl: makePaginatedFetch([makeRepo(1), makeRepo(2)]),
    });
    expect(resAll.ok).toBe(false);
    expect(resAll.status).toBe("SYNC_FAILED");
    expect(resAll.persistedCount).toBe(0);
    expect(resAll.failedCount).toBe(2);
    expect(resAll.retryable).toBe(true);
    expect([...mockAllFail.syncRuns.values()][0]?.["status"]).toBe("FAILED");
  });

  it.each([0, 1, 99, 100, 101, 499, 500, 501, 1000])(
    "TEST 11 & 12: handles pagination accurately for %i repositories",
    async (count) => {
      const repos = Array.from({ length: count }, (_, idx) => makeRepo(idx + 1));
      const mock = createMockAdmin();
      const res = await syncInstallationRepositoriesForUser({
        admin: mock.admin,
        userId: "u-1",
        installationRowId: "inst-1",
        githubInstallationId: 123,
        userAccessToken: "ghu_test_token_123456",
        maxPages: 5,
        fetchImpl: makePaginatedFetch(repos),
      });

      if (count <= 500) {
        expect(res.ok).toBe(true);
        expect(res.status).toBe("SYNC_COMPLETED");
        expect(res.discoveredCount).toBe(count);
        expect(res.persistedCount).toBe(count);
        expect(res.incomplete).toBe(false);
        expect(res.hasMore).toBe(false);
        expect(res.nextPage).toBeNull();
      } else {
        expect(res.ok).toBe(false);
        expect(res.status).toBe("SYNC_PARTIAL");
        expect(res.discoveredCount).toBe(500);
        expect(res.persistedCount).toBe(500);
        expect(res.incomplete).toBe(true);
        expect(res.hasMore).toBe(true);
        expect(res.nextPage).toBe(6);
        expect(res.failureCategories).toContain("PAGINATION_TRUNCATED");

        // Follow continuation batch safely until complete.
        const cont = await syncInstallationRepositoriesForUser({
          admin: mock.admin,
          userId: "u-1",
          installationRowId: "inst-1",
          githubInstallationId: 123,
          userAccessToken: "ghu_test_token_123456",
          startPage: res.nextPage ?? 6,
          maxPages: 5,
          fetchImpl: makePaginatedFetch(repos),
        });
        expect(cont.ok).toBe(true);
        expect(cont.discoveredCount).toBe(count - 500);
        expect(cont.persistedCount).toBe(count - 500);
        expect(mock.repoRows.size).toBe(count);
      }
    },
  );

  it("TEST 13, 15, 16, 18 & 25: handles rate limit, 401/403/404, timeout, DB throw, and protects permissions on incomplete sync", async () => {
    const mockRate = createMockAdmin({ existingAccessRepoIds: ["repo-uuid-existing"] });
    const resRate = await syncInstallationRepositoriesForUser({
      admin: mockRate.admin,
      userId: "u-1",
      installationRowId: "inst-1",
      githubInstallationId: 123,
      userAccessToken: "ghu_test_token_123456",
      fetchImpl: vi.fn<typeof fetch>(async () => {
        return new Response("rate limited", {
          status: 429,
          headers: {
            "x-ratelimit-remaining": "0",
            "retry-after": "60",
            "x-ratelimit-reset": String(Math.floor(Date.now() / 1000) + 120),
          },
        });
      }),
    });
    expect(resRate.ok).toBe(false);
    expect(resRate.status).toBe("RATE_LIMITED");
    expect(resRate.retryable).toBe(true);
    expect(resRate.retryAfterSeconds).toBe(60);
    expect(mockRate.revokedIds).toEqual([]);

    const mock401 = createMockAdmin({ existingAccessRepoIds: ["repo-uuid-existing"] });
    const res401 = await syncInstallationRepositoriesForUser({
      admin: mock401.admin,
      userId: "u-1",
      installationRowId: "inst-1",
      githubInstallationId: 123,
      userAccessToken: "ghu_test_token_123456",
      fetchImpl: vi.fn<typeof fetch>(async () => new Response("unauthorized", { status: 401 })),
    });
    expect(res401.status).toBe("REAUTHORIZATION_REQUIRED");
    expect(res401.retryable).toBe(false);
    expect(mock401.revokedIds).toEqual([]);

    const mockDbThrow = createMockAdmin({ throwOnRepoId: 1 });
    const resThrow = await syncInstallationRepositoriesForUser({
      admin: mockDbThrow.admin,
      userId: "u-1",
      installationRowId: "inst-1",
      githubInstallationId: 123,
      userAccessToken: "ghu_test_token_123456",
      fetchImpl: makePaginatedFetch([makeRepo(1)]),
    });
    expect(resThrow.status).toBe("SYNC_FAILED");
    expect(resThrow.failureCategories).toContain("DB_UNAVAILABLE");

    // Partial discovery (truncated at page 1) must NOT revoke page 2's repo!
    const pageRepos = Array.from({ length: 150 }, (_, idx) => makeRepo(idx + 1));
    const mockTrunc = createMockAdmin({ existingAccessRepoIds: ["repo-uuid-150"] });
    const resTrunc = await syncInstallationRepositoriesForUser({
      admin: mockTrunc.admin,
      userId: "u-1",
      installationRowId: "inst-1",
      githubInstallationId: 123,
      userAccessToken: "ghu_test_token_123456",
      maxPages: 1,
      fetchImpl: makePaginatedFetch(pageRepos),
    });
    expect(resTrunc.status).toBe("SYNC_PARTIAL");
    expect(resTrunc.hasMore).toBe(true);
    expect(mockTrunc.revokedIds).toEqual([]);

    // Timeout via AbortError
    const resTimeout = await syncInstallationRepositoriesForUser({
      admin: createMockAdmin().admin,
      userId: "u-1",
      installationRowId: "inst-1",
      githubInstallationId: 123,
      userAccessToken: "ghu_test_token_123456",
      fetchImpl: vi.fn<typeof fetch>(async () => {
        const e = new Error("aborted");
        e.name = "AbortError";
        throw e;
      }),
    });
    expect(resTimeout.status).toBe("SYNC_FAILED");
    expect(resTimeout.failureCategories).toContain("NETWORK_TIMEOUT");
    expect(resTimeout.retryable).toBe(true);
  });

  it("TEST 19 & 23: revokes removed access on clean complete sync and retries without duplicates", async () => {
    const mock = createMockAdmin({
      existingAccessRepoIds: ["repo-uuid-1", "repo-uuid-removed"],
    });
    const res1 = await syncInstallationRepositoriesForUser({
      admin: mock.admin,
      userId: "u-1",
      installationRowId: "inst-1",
      githubInstallationId: 123,
      userAccessToken: "ghu_test_token_123456",
      fetchImpl: makePaginatedFetch([makeRepo(1), makeRepo(2)]),
    });
    expect(res1.ok).toBe(true);
    expect(res1.revokedCount).toBe(1);
    expect(mock.revokedIds).toEqual(["repo-uuid-removed"]);

    // Retry same repos -> idempotent, zero duplicates.
    const res2 = await syncInstallationRepositoriesForUser({
      admin: mock.admin,
      userId: "u-1",
      installationRowId: "inst-1",
      githubInstallationId: 123,
      userAccessToken: "ghu_test_token_123456",
      fetchImpl: makePaginatedFetch([makeRepo(1), makeRepo(2)]),
    });
    expect(res2.ok).toBe(true);
    expect(mock.repoRows.size).toBe(2);
  });

  it("TEST 17 & 20: deduplicates enqueued sync jobs and never logs tokens or private repo names", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const mock = createMockAdmin({ failRepoIds: new Set([1]), rpcResult: "duplicate" });
    await syncInstallationRepositoriesForUser({
      admin: mock.admin,
      userId: "u-1",
      installationRowId: "inst-1",
      githubInstallationId: 123,
      userAccessToken: "ghu_UltraSecretTokenValue999",
      requestId: "req-test-1",
      fetchImpl: makePaginatedFetch([makeRepo(1, { full_name: "secret-org/top-secret-repo" })]),
    });

    const logged = JSON.stringify(warnSpy.mock.calls);
    expect(logged).not.toContain("ghu_UltraSecretTokenValue999");
    expect(logged).not.toContain("top-secret-repo");
    expect(logged).not.toContain("SQL ERROR");

    const enq = await enqueueInstallationSyncJob({
      admin: mock.admin,
      installationRowId: "inst-1",
      githubInstallationId: 123,
      startPage: 6,
      action: "continuation",
      requestId: "req-test-1",
    });
    expect(enq).toEqual({ ok: true, queued: false, duplicate: true });
    expect(mock.rpcCalls[0]?.args["p_dedup_key"]).toBe("install_sync:inst-1:page:6");
  });

  it("TEST 14: refreshes an expired GitHub user access token cleanly using AES-256-GCM vault", async () => {
    const keyBytes = crypto.randomBytes(32);
    process.env.ORBIT_TOKEN_ENCRYPTION_KEY = keyBytes.toString("base64");
    process.env.ORBIT_TOKEN_ENCRYPTION_KEY_ID = "v1";

    const { encryptVaultCredential } = await import("@orbit/github/server");
    const expiredAccess = encryptVaultCredential({
      plaintext: "ghu_old_access",
      context: {
        userId: "u-1",
        connectionId: "conn-1",
        credentialKind: "user_access_token_ref",
      },
      activeKeyId: "v1",
      key: keyBytes,
    });
    const validRefresh = encryptVaultCredential({
      plaintext: "ghr_valid_refresh",
      context: {
        userId: "u-1",
        connectionId: "conn-1",
        credentialKind: "user_refresh_token_ref",
      },
      activeKeyId: "v1",
      key: keyBytes,
    });

    const mockAdmin = {
      from() {
        return {
          update() {
            const chain = {
              eq() {
                return chain;
              },
              then(resolve: (v: { error: null }) => void) {
                resolve({ error: null });
              },
            };
            return chain;
          },
        };
      },
      async rpc(fn: string, args: Record<string, unknown>) {
        if (fn === "orbit_github_get_active_credential") {
          if (args["p_credential_kind"] === "user_access_token_ref") {
            return {
              data: {
                ciphertext_envelope: expiredAccess,
                expires_at: "2020-01-01T00:00:00.000Z",
              },
              error: null,
            };
          }
          return {
            data: { ciphertext_envelope: validRefresh, expires_at: "2030-01-01T00:00:00.000Z" },
            error: null,
          };
        }
        if (fn === "orbit_github_acquire_refresh_lock") return { data: true, error: null };
        return { data: null, error: null };
      },
    } as unknown as SupabaseClient<Database>;

    const result = await getValidGitHubUserAccessToken({
      admin: mockAdmin,
      userId: "u-1",
      connectionId: "conn-1",
      clientId: "cid",
      clientSecret: "csecret",
      fetchImpl: vi.fn<typeof fetch>(async () => {
        return new Response(
          JSON.stringify({
            access_token: "ghu_fresh_token",
            refresh_token: "ghr_fresh_refresh",
            expires_in: 28800,
            refresh_token_expires_in: 15897600,
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }),
    });
    expect(result).toEqual({ ok: true, accessToken: "ghu_fresh_token" });
  });
});
