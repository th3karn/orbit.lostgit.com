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
  normalizeRepoRelativePath,
  parseRateLimitHeaders,
  resolveGitHubAppEnv,
  sanitizeGitHubErrorText,
  validateAuthorizationStateRecord,
  isSensitiveRepoFilePath,
} from "../src/index.js";
import {
  buildInstallationTokenCacheKey,
  getScopedInstallationToken,
  invalidateInstallationTokenCacheForPrefix,
  verifyGitHubWebhookSignature,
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
