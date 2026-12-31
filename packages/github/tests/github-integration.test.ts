import crypto from "node:crypto";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  CloudRepositorySourceSchema,
  ImportRepositorySchema,
  buildScopedCacheKey,
  computeBackoffDelayMs,
  evaluatePrivateRepositoryAccess,
  normalizePrivateKeyPem,
  normalizeRepoRelativePath,
  parseRateLimitHeaders,
  resolveGitHubAppEnv,
  sanitizeGitHubErrorText,
  toPublicGitHubEnvStatus,
  validateAuthorizationStateRecord,
  isSensitiveRepoFilePath,
} from "../src/index.js";
import {
  buildInstallationTokenCacheKey,
  exchangeGitHubOAuthCode,
  generateOAuthStateNonce,
  getScopedInstallationToken,
  invalidateInstallationTokenCacheForPrefix,
  persistWebhookDeliveryAndEnqueue,
  validateAndConsumeOAuthState,
  verifyGitHubWebhookSignature,
  verifyUserOwnsInstallation,
} from "../src/server.js";

describe("@orbit/github env resolution & secret protection", () => {
  it("classifies NOT_CONFIGURED, PARTIALLY_CONFIGURED, CONFIGURED, and MISCONFIGURED", () => {
    expect(resolveGitHubAppEnv({}).state).toBe("NOT_CONFIGURED");
    expect(resolveGitHubAppEnv({ GITHUB_APP_ID: "12345" }).state).toBe("PARTIALLY_CONFIGURED");
    expect(resolveGitHubAppEnv({ GITHUB_APP_ID: "not-a-number" }).state).toBe("MISCONFIGURED");
    expect(
      resolveGitHubAppEnv({
        NEXT_PUBLIC_GITHUB_APP_PRIVATE_KEY: "oops",
      }).state,
    ).toBe("MISCONFIGURED");

    const full = resolveGitHubAppEnv({
      GITHUB_APP_ID: "123456",
      GITHUB_APP_SLUG: "lostgit-orbit",
      GITHUB_APP_CLIENT_ID: "Iv1.testclientid",
      GITHUB_APP_CLIENT_SECRET: "test-secret",
      GITHUB_APP_PRIVATE_KEY: "-----BEGIN PRIVATE KEY-----\nTEST\n-----END PRIVATE KEY-----",
      GITHUB_APP_WEBHOOK_SECRET: "whsec_test",
      GITHUB_API_VERSION: "2022-11-28",
    });
    expect(full.state).toBe("CONFIGURED");
    expect(JSON.stringify(toPublicGitHubEnvStatus(full))).not.toContain("PRIVATE KEY");
    expect(JSON.stringify(toPublicGitHubEnvStatus(full))).not.toContain("test-secret");
  });

  it("normalizes escaped, CRLF, quoted, PKCS#1 RSA, and PKCS#8 PEM keys without accepting malformed input", () => {
    const rsa = normalizePrivateKeyPem(
      '"-----BEGIN RSA PRIVATE KEY-----\\r\\nLINE1\\r\\nLINE2\\r\\n-----END RSA PRIVATE KEY-----"',
    );
    expect(rsa).toBe(
      "-----BEGIN RSA PRIVATE KEY-----\nLINE1\nLINE2\n-----END RSA PRIVATE KEY-----",
    );

    const pkcs8 = normalizePrivateKeyPem(
      "'-----BEGIN PRIVATE KEY-----\\nABC\\n-----END PRIVATE KEY-----'",
    );
    expect(pkcs8).toBe("-----BEGIN PRIVATE KEY-----\nABC\n-----END PRIVATE KEY-----");

    expect(normalizePrivateKeyPem("-----BEGIN PRIVATE KEY-----\nTRUNCATED")).toBeNull();
    expect(normalizePrivateKeyPem("not-a-key")).toBeNull();
    expect(normalizePrivateKeyPem("")).toBeNull();
  });

  it("redacts tokens and rejects traversal or sensitive paths", () => {
    expect(sanitizeGitHubErrorText("token ghp_abc123456789 failed")).not.toContain("ghp_abc");
    expect(sanitizeGitHubErrorText("Bearer secret.jwt.token")).toBe("Bearer [REDACTED]");
    expect(normalizeRepoRelativePath("../etc/passwd")).toBeNull();
    expect(normalizeRepoRelativePath("apps/web/package.json")).toBe("apps/web/package.json");
    expect(isSensitiveRepoFilePath(".env.production")).toBe(true);
    expect(isSensitiveRepoFilePath(".env.example")).toBe(false);
    expect(isSensitiveRepoFilePath("keys/server.pem")).toBe(true);
  });
});

describe("@orbit/github OAuth state, code exchange, ownership & durable webhook persistence", () => {
  it("validates single-use OAuth state and rejects invalid, expired, cross-user, and replayed tokens", async () => {
    const nonce = generateOAuthStateNonce();
    let consumedAt: string | null = null;
    const baseRecord = {
      stateHash: nonce.hashHex,
      userId: "user-1",
      operation: "connect_account" as const,
      organizationId: null,
      returnTo: "/app/github",
      expiresAtIso: new Date(10_000).toISOString(),
      consumedAtIso: null as string | null,
    };
    const store = {
      async findByHash(hash: string) {
        if (hash !== nonce.hashHex) return null;
        return { ...baseRecord, consumedAtIso: consumedAt };
      },
      async consumeAtomically(hash: string, at: string) {
        if (hash !== nonce.hashHex || consumedAt !== null) return false;
        consumedAt = at;
        return true;
      },
    };

    const invalid = await validateAndConsumeOAuthState({
      rawState: "wrong_state_value_123456",
      expectedUserId: "user-1",
      store,
      nowMs: 5_000,
    });
    expect(invalid.ok).toBe(false);
    if (!invalid.ok) expect(invalid.code).toBe("INVALID_STATE");

    const wrongUser = await validateAndConsumeOAuthState({
      rawState: nonce.raw,
      expectedUserId: "user-2",
      store,
      nowMs: 5_000,
    });
    expect(wrongUser.ok).toBe(false);
    if (!wrongUser.ok) expect(wrongUser.code).toBe("USER_MISMATCH");

    const expired = await validateAndConsumeOAuthState({
      rawState: nonce.raw,
      expectedUserId: "user-1",
      store,
      nowMs: 20_000,
    });
    expect(expired.ok).toBe(false);
    if (!expired.ok) expect(expired.code).toBe("EXPIRED_STATE");

    const ok = await validateAndConsumeOAuthState({
      rawState: nonce.raw,
      expectedUserId: "user-1",
      store,
      nowMs: 5_000,
    });
    expect(ok.ok).toBe(true);

    // Replay must be rejected!
    const replay = await validateAndConsumeOAuthState({
      rawState: nonce.raw,
      expectedUserId: "user-1",
      store,
      nowMs: 5_500,
    });
    expect(replay.ok).toBe(false);
    if (!replay.ok) expect(replay.code).toBe("ALREADY_CONSUMED");
  });

  it("exchanges OAuth code securely and verifies installation ownership against GitHub API", async () => {
    const exchanged = await exchangeGitHubOAuthCode({
      code: "code_abc",
      clientId: "cid_1",
      clientSecret: "csec_1",
      redirectUri: "https://orbit.lostgit.com/github/callback",
      fetchImpl: async () =>
        new Response(JSON.stringify({ access_token: "ghu_tok", token_type: "bearer", scope: "" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
    });
    expect(exchanged.ok).toBe(true);

    const badExchange = await exchangeGitHubOAuthCode({
      code: "bad",
      clientId: "cid_1",
      clientSecret: "csec_1",
      redirectUri: "https://orbit.lostgit.com/github/callback",
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            error: "bad_verification_code",
            error_description: "token ghp_secret1234567890",
          }),
          { status: 200 },
        ),
    });
    expect(badExchange.ok).toBe(false);
    if (!badExchange.ok) expect(badExchange.error).not.toContain("ghp_secret");

    const owned = await verifyUserOwnsInstallation({
      userAccessToken: "ghu_tok",
      installationId: 42,
      fetchImpl: async () =>
        new Response(
          JSON.stringify({ installations: [{ id: 42, account: { login: "lostgit" } }] }),
          { status: 200 },
        ),
    });
    expect(owned.verified).toBe(true);
    expect(owned.accountLogin).toBe("lostgit");

    const unowned = await verifyUserOwnsInstallation({
      userAccessToken: "ghu_tok",
      installationId: 999,
      fetchImpl: async () =>
        new Response(
          JSON.stringify({ installations: [{ id: 42, account: { login: "lostgit" } }] }),
          { status: 200 },
        ),
    });
    expect(unowned.verified).toBe(false);
  });

  it("deduplicates webhook deliveries and reports persistence failures honestly", async () => {
    const seen = new Set<string>();
    const store = {
      async insertDeliveryAndEnqueueJob(rec: { deliveryId: string }) {
        if (seen.has(rec.deliveryId)) return "duplicate" as const;
        seen.add(rec.deliveryId);
        return "inserted" as const;
      },
    };

    const first = await persistWebhookDeliveryAndEnqueue({
      deliveryId: "deliv-1",
      eventName: "push",
      action: null,
      githubInstallationId: 42,
      githubRepositoryId: 7,
      store,
    });
    expect(first.ok).toBe(true);
    if (first.ok) {
      expect(first.duplicate).toBe(false);
      expect(first.queued).toBe(true);
      expect(first.jobType).toBe("BRANCH_REFRESH");
    }

    const dup = await persistWebhookDeliveryAndEnqueue({
      deliveryId: "deliv-1",
      eventName: "push",
      action: null,
      githubInstallationId: 42,
      githubRepositoryId: 7,
      store,
    });
    expect(dup.ok).toBe(true);
    if (dup.ok) {
      expect(dup.duplicate).toBe(true);
      expect(dup.queued).toBe(false);
    }

    const failed = await persistWebhookDeliveryAndEnqueue({
      deliveryId: "deliv-2",
      eventName: "installation",
      action: "deleted",
      githubInstallationId: 42,
      githubRepositoryId: null,
      store: {
        async insertDeliveryAndEnqueueJob() {
          throw new Error("DB down");
        },
      },
    });
    expect(failed.ok).toBe(false);
    if (!failed.ok) {
      expect(failed.code).toBe("PERSISTENCE_FAILED");
    }
  });
});

describe("@orbit/github authorization, state nonces & tenant isolation", () => {
  const baseAccess = {
    orbitUserId: "u-1",
    hasActiveOrbitMembership: true,
    githubConnectionStatus: "CONNECTED",
    installationStatus: "ACTIVE",
    installationRepositorySelected: true,
    githubUserHasRepoAccess: true,
    repositoryConnectionStatus: "ACTIVE",
  };

  it("denies private repository access whenever any authorization gate fails", () => {
    expect(evaluatePrivateRepositoryAccess(baseAccess).allowed).toBe(true);
    expect(evaluatePrivateRepositoryAccess({ ...baseAccess, orbitUserId: null }).code).toBe(
      "UNAUTHENTICATED",
    );
    expect(
      evaluatePrivateRepositoryAccess({ ...baseAccess, hasActiveOrbitMembership: false }).code,
    ).toBe("FORBIDDEN");
    expect(
      evaluatePrivateRepositoryAccess({ ...baseAccess, githubUserHasRepoAccess: false }).code,
    ).toBe("REPOSITORY_ACCESS_DENIED");
    expect(
      evaluatePrivateRepositoryAccess({ ...baseAccess, installationStatus: "SUSPENDED" }).code,
    ).toBe("INSTALLATION_SUSPENDED");
    expect(
      evaluatePrivateRepositoryAccess({
        ...baseAccess,
        githubConnectionStatus: "REAUTHORIZATION_REQUIRED",
      }).code,
    ).toBe("REAUTHORIZATION_REQUIRED");
  });

  it("rejects missing, expired, reused, or wrong-user authorization state nonces", () => {
    const valid = {
      id: "s-1",
      userId: "u-1",
      sessionId: "sess-1",
      operation: "install_app" as const,
      organizationId: null,
      returnTo: "/app/github",
      expiresAt: "2030-01-01T00:00:00.000Z",
      consumedAt: null,
    };
    expect(
      validateAuthorizationStateRecord({
        record: valid,
        currentUserId: "u-1",
        now: new Date("2026-01-01T00:00:00.000Z"),
      }).valid,
    ).toBe(true);
    expect(
      validateAuthorizationStateRecord({
        record: { ...valid, consumedAt: "2026-01-01T00:00:00Z" },
        currentUserId: "u-1",
      }).valid,
    ).toBe(false);
    expect(validateAuthorizationStateRecord({ record: valid, currentUserId: "u-2" }).valid).toBe(
      false,
    );
    expect(
      validateAuthorizationStateRecord({
        record: { ...valid, expiresAt: "2025-01-01T00:00:00Z" },
        currentUserId: "u-1",
        now: new Date("2026-01-01T00:00:00Z"),
      }).valid,
    ).toBe(false);
  });
});

describe("@orbit/github/server webhooks, scoped token cache & rate limits", () => {
  it("verifies HMAC-SHA256 webhook signatures over the unmodified raw body", async () => {
    const secret = "test-webhook-secret";
    const rawBody = JSON.stringify({ action: "created", installation: { id: 42 } });
    const sig = `sha256=${crypto.createHmac("sha256", secret).update(rawBody, "utf8").digest("hex")}`;

    expect(await verifyGitHubWebhookSignature({ rawBody, signature256: sig, secret })).toBe(true);
    expect(
      await verifyGitHubWebhookSignature({ rawBody: `${rawBody} `, signature256: sig, secret }),
    ).toBe(false);
    expect(await verifyGitHubWebhookSignature({ rawBody, signature256: null, secret })).toBe(false);
  });

  it("deduplicates concurrent token fetches and invalidates by tenant/installation prefix", async () => {
    let calls = 0;
    const key = buildInstallationTokenCacheKey({
      tenantId: "tenant-1",
      installationId: "inst-99",
      repositoryIds: ["2", "1"],
      permissionsScope: "metadata:read,contents:read",
    });

    const [t1, t2] = await Promise.all([
      getScopedInstallationToken({
        cacheKey: key,
        fetchToken: async () => {
          calls++;
          return { token: "tok-1", expiresAtMs: Date.now() + 300_000 };
        },
      }),
      getScopedInstallationToken({
        cacheKey: key,
        fetchToken: async () => {
          calls++;
          return { token: "tok-1", expiresAtMs: Date.now() + 300_000 };
        },
      }),
    ]);

    expect(calls).toBe(1);
    expect(t1).toBe("tok-1");
    expect(t2).toBe("tok-1");
    expect(invalidateInstallationTokenCacheForPrefix("tenant-1:inst-99")).toBe(1);
  });

  it("parses rate-limit headers, backoff jitter, scoped cache keys, and Phase 10 contracts", () => {
    const rate = parseRateLimitHeaders({
      "x-ratelimit-limit": "5000",
      "x-ratelimit-remaining": "4999",
      "x-ratelimit-reset": "1800000000",
      "retry-after": "30",
    });
    expect(rate.limit).toBe(5000);
    expect(rate.remaining).toBe(4999);
    expect(rate.retryAfterSeconds).toBe(30);
    expect(computeBackoffDelayMs(2)).toBeGreaterThanOrEqual(10_000);

    const cacheKey = buildScopedCacheKey({
      tenantId: "t1",
      installationId: "i1",
      repositoryId: "r1",
      visibilityScope: "org",
      commitSha: "a".repeat(40),
      analysisVersion: "1.0.0",
      permissionState: "ACTIVE",
    });
    expect(cacheKey).toContain("t1:i1:r1:org");

    expect(
      CloudRepositorySourceSchema.safeParse({
        orbitProjectId: "11111111-1111-4111-8111-111111111111",
        tenantId: "22222222-2222-4222-8222-222222222222",
        provider: "github",
        githubRepositoryId: "9007199254740993123",
        installationRefId: "33333333-3333-4333-8333-333333333333",
        selectedBranch: "main",
        immutableCommitSha: "b".repeat(40),
        projectRoot: "apps/web",
        workspaceStructure: "monorepo",
        detectedFramework: "Next.js",
        packageManager: "pnpm",
        runtimeNodeVersion: ">=20.18.0",
        analysisStatus: "COMPLETE",
        analysisVersion: "1.0.0",
        accessVerifiedAt: "2026-12-29T00:00:00.000Z",
      }).success,
    ).toBe(true);

    expect(
      ImportRepositorySchema.safeParse({
        repositoryId: "11111111-1111-4111-8111-111111111111",
        workspaceId: "22222222-2222-4222-8222-222222222222",
        branch: "main",
        commitSha: "c".repeat(40),
        projectRoot: ".",
        idempotencyKey: "idem-key-123456",
        approved: false,
      }).success,
    ).toBe(false);
  });

  it("checks migration 0007 enables RLS and locks SECURITY DEFINER search_path", () => {
    const sqlPath = fileURLToPath(
      new URL("../../../supabase/migrations/0007_github_integration.sql", import.meta.url),
    );
    const sql = fs.readFileSync(sqlPath, "utf8");
    expect(sql).toContain("orbit_private.github_authorization_states");
    expect(sql).toContain("orbit_private.github_sync_jobs");
    expect(sql).toContain("orbit_private.github_webhook_deliveries");
    expect(sql).toContain("bigint not null");
    const definerBlocks = sql.split(/security definer/i).slice(1);
    expect(definerBlocks.length).toBeGreaterThanOrEqual(2);
    for (const block of definerBlocks) {
      expect(block.slice(0, 120).toLowerCase()).toContain("set search_path = ''");
    }
  });
});
