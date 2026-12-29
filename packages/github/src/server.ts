/**
 * SERVER-ONLY entry point for @orbit/github.
 * Uses official @octokit/app, @octokit/rest, and @octokit/webhooks-methods.
 * NEVER import this module into browser components or apps/desktop/src/.
 */
import crypto from "node:crypto";
import { App } from "@octokit/app";
import { Octokit } from "@octokit/rest";
import { verify } from "@octokit/webhooks-methods";
import { parseRateLimitHeaders, type GitHubRateLimitSnapshot } from "./contracts.js";
import {
  DEFAULT_GITHUB_API_VERSION,
  resolveGitHubAppEnv,
  type GitHubAppServerConfig,
} from "./env.js";
import { GitHubIntegrationError } from "./errors.js";

if ("window" in globalThis) {
  throw new Error("@orbit/github/server must never be imported in browser bundles.");
}

export interface TokenCacheEntry {
  readonly token: string;
  readonly expiresAtMs: number;
}

const installationTokenCache = new Map<string, TokenCacheEntry>();
const inflightTokenRequests = new Map<string, Promise<TokenCacheEntry>>();

export function generateOAuthStateNonce(): { readonly raw: string; readonly hashHex: string } {
  const raw = crypto.randomBytes(24).toString("base64url");
  const hashHex = crypto.createHash("sha256").update(raw, "utf8").digest("hex");
  return { raw, hashHex };
}

export function hashStateNonce(raw: string): string {
  return crypto.createHash("sha256").update(raw, "utf8").digest("hex");
}

export function createGitHubAppClient(env: Readonly<Record<string, string | undefined>>): {
  readonly app: App;
  readonly config: GitHubAppServerConfig;
} {
  const config = resolveGitHubAppEnv(env);
  if (
    config.state !== "CONFIGURED" ||
    !config.appId ||
    !config.privateKey ||
    !config.clientId ||
    !config.clientSecret
  ) {
    throw new GitHubIntegrationError(
      "GITHUB_NOT_CONFIGURED",
      "Orbit GitHub App credentials are not fully configured on the server.",
    );
  }

  const app = new App({
    appId: config.appId,
    privateKey: config.privateKey,
    oauth: {
      clientId: config.clientId,
      clientSecret: config.clientSecret,
    },
    Octokit: Octokit.defaults({
      headers: {
        "X-GitHub-Api-Version": config.apiVersion || DEFAULT_GITHUB_API_VERSION,
      },
    }),
  });

  return { app, config };
}

/**
 * Verifies an incoming GitHub webhook delivery over the unmodified raw request body
 * using the official @octokit/webhooks-methods HMAC-SHA256 verifier.
 */
export async function verifyGitHubWebhookSignature(params: {
  readonly rawBody: string;
  readonly signature256: string | null | undefined;
  readonly secret: string | null | undefined;
}): Promise<boolean> {
  if (!params.secret || !params.signature256 || !params.signature256.startsWith("sha256=")) {
    return false;
  }
  try {
    return await verify(params.secret, params.rawBody, params.signature256);
  } catch {
    return false;
  }
}

export function buildInstallationTokenCacheKey(params: {
  readonly tenantId: string;
  readonly installationId: string;
  readonly repositoryIds?: readonly string[];
  readonly permissionsScope: string;
}): string {
  const sortedRepos = [...(params.repositoryIds ?? [])].sort().join(",");
  return `${params.tenantId}:${params.installationId}:${params.permissionsScope}:${sortedRepos}`;
}

/**
 * Deduplicates concurrent installation token refreshes and scopes cache entries by tenant + installation + repos.
 */
export async function getScopedInstallationToken(params: {
  readonly cacheKey: string;
  readonly fetchToken: () => Promise<TokenCacheEntry>;
  readonly nowMs?: number;
}): Promise<string> {
  const now = params.nowMs ?? Date.now();
  const cached = installationTokenCache.get(params.cacheKey);
  if (cached && cached.expiresAtMs - 60_000 > now) {
    return cached.token;
  }

  const inflight = inflightTokenRequests.get(params.cacheKey);
  if (inflight) {
    return (await inflight).token;
  }

  const promise = params.fetchToken().finally(() => {
    inflightTokenRequests.delete(params.cacheKey);
  });
  inflightTokenRequests.set(params.cacheKey, promise);
  const entry = await promise;
  installationTokenCache.set(params.cacheKey, entry);
  return entry.token;
}

export function invalidateInstallationTokenCacheForPrefix(prefix: string): number {
  let removed = 0;
  for (const key of installationTokenCache.keys()) {
    if (key.startsWith(prefix)) {
      installationTokenCache.delete(key);
      removed++;
    }
  }
  return removed;
}

export function extractRateLimitFromResponse(
  headers: Readonly<Record<string, string | undefined>>,
): GitHubRateLimitSnapshot {
  return parseRateLimitHeaders(headers);
}

export function createUserOctokit(
  userAccessToken: string,
  apiVersion = DEFAULT_GITHUB_API_VERSION,
): Octokit {
  return new Octokit({
    auth: userAccessToken,
    headers: { "X-GitHub-Api-Version": apiVersion },
  });
}

export * from "./index.js";
