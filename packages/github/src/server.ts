/**
 * SERVER-ONLY entry point for @orbit/github.
 * Uses official @octokit/app, @octokit/rest, and @octokit/webhooks-methods.
 * NEVER import this module into browser components or apps/desktop/src/.
 */
import crypto from "node:crypto";
import { App } from "@octokit/app";
import { Octokit } from "@octokit/rest";
import { verify } from "@octokit/webhooks-methods";
import { sanitizeGitHubErrorText } from "./auth-state.js";
import { type GitHubRateLimitSnapshot, parseRateLimitHeaders } from "./contracts.js";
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

function timingSafeHexEqual(a: string, b: string): boolean {
  if (!/^[0-9a-f]{64}$/i.test(a) || !/^[0-9a-f]{64}$/i.test(b)) {
    return false;
  }
  return crypto.timingSafeEqual(Buffer.from(a, "hex"), Buffer.from(b, "hex"));
}

export interface StoredOAuthStateRecord {
  readonly stateHash: string;
  readonly userId: string;
  readonly operation: "connect_account" | "install_app" | "reauthorize";
  readonly organizationId: string | null;
  readonly returnTo: string;
  readonly expiresAtIso: string;
  readonly consumedAtIso: string | null;
}

export interface OAuthStateStore {
  findByHash(stateHash: string): Promise<StoredOAuthStateRecord | null>;
  consumeAtomically(stateHash: string, consumedAtIso: string): Promise<boolean>;
}

/**
 * Single-use OAuth state validator & consumer.
 * Rejects missing, malformed, unknown, expired, cross-user, and already-consumed state tokens.
 */
export async function validateAndConsumeOAuthState(params: {
  readonly rawState: string;
  readonly expectedUserId: string;
  readonly store: OAuthStateStore;
  readonly nowMs?: number;
}): Promise<
  | { readonly ok: true; readonly record: StoredOAuthStateRecord }
  | {
      readonly ok: false;
      readonly code: "INVALID_STATE" | "EXPIRED_STATE" | "ALREADY_CONSUMED" | "USER_MISMATCH";
    }
> {
  if (!params.rawState || params.rawState.length < 16 || params.rawState.length > 256) {
    return { ok: false, code: "INVALID_STATE" };
  }
  const presentedHash = hashStateNonce(params.rawState);
  const record = await params.store.findByHash(presentedHash);
  if (!record || !timingSafeHexEqual(presentedHash, record.stateHash)) {
    return { ok: false, code: "INVALID_STATE" };
  }
  if (record.userId !== params.expectedUserId) {
    return { ok: false, code: "USER_MISMATCH" };
  }
  if (record.consumedAtIso !== null) {
    return { ok: false, code: "ALREADY_CONSUMED" };
  }
  const nowMs = params.nowMs ?? Date.now();
  if (nowMs > Date.parse(record.expiresAtIso)) {
    return { ok: false, code: "EXPIRED_STATE" };
  }
  const consumed = await params.store.consumeAtomically(
    presentedHash,
    new Date(nowMs).toISOString(),
  );
  if (!consumed) {
    return { ok: false, code: "ALREADY_CONSUMED" };
  }
  return { ok: true, record };
}

/**
 * Securely exchanges a GitHub OAuth authorization code for a user token server-side.
 * Never logs or returns raw client secrets; sanitizes upstream error text.
 */
export async function exchangeGitHubOAuthCode(params: {
  readonly code: string;
  readonly clientId: string;
  readonly clientSecret: string;
  readonly redirectUri: string;
  readonly fetchImpl?: typeof fetch;
}): Promise<
  | {
      readonly ok: true;
      readonly accessToken: string;
      readonly scope: string;
      readonly tokenType: string;
    }
  | { readonly ok: false; readonly error: string }
> {
  if (!params.code || params.code.length > 256) {
    return { ok: false, error: "Invalid authorization code." };
  }
  const fetchFn = params.fetchImpl ?? globalThis.fetch;
  try {
    const resp = await fetchFn("https://github.com/login/oauth/access_token", {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        client_id: params.clientId,
        client_secret: params.clientSecret,
        code: params.code,
        redirect_uri: params.redirectUri,
      }),
    });
    if (!resp.ok) {
      return { ok: false, error: `GitHub token endpoint returned HTTP ${resp.status}.` };
    }
    const json = (await resp.json()) as {
      access_token?: string;
      token_type?: string;
      scope?: string;
      error?: string;
      error_description?: string;
    };
    if (json.error || !json.access_token) {
      return {
        ok: false,
        error: sanitizeGitHubErrorText(
          json.error_description ?? json.error ?? "Missing access_token in response.",
        ),
      };
    }
    return {
      ok: true,
      accessToken: json.access_token,
      tokenType: json.token_type ?? "bearer",
      scope: json.scope ?? "",
    };
  } catch (err) {
    return {
      ok: false,
      error: sanitizeGitHubErrorText(err instanceof Error ? err.message : "OAuth exchange failed."),
    };
  }
}

/**
 * Verifies independently that the authenticated GitHub user owns/can access the given installation_id.
 * Never trusts `?installation_id=` from a browser redirect alone.
 */
export async function verifyUserOwnsInstallation(params: {
  readonly userAccessToken: string;
  readonly installationId: number;
  readonly apiVersion?: string;
  readonly fetchImpl?: typeof fetch;
}): Promise<{
  readonly verified: boolean;
  readonly accountLogin: string | null;
  readonly error: string | null;
}> {
  if (!Number.isInteger(params.installationId) || params.installationId <= 0) {
    return { verified: false, accountLogin: null, error: "Invalid installation_id." };
  }
  const fetchFn = params.fetchImpl ?? globalThis.fetch;
  try {
    const resp = await fetchFn("https://api.github.com/user/installations?per_page=100", {
      method: "GET",
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${params.userAccessToken}`,
        "X-GitHub-Api-Version": params.apiVersion ?? DEFAULT_GITHUB_API_VERSION,
        "User-Agent": "orbit-lostgit",
      },
    });
    if (!resp.ok) {
      return {
        verified: false,
        accountLogin: null,
        error: `GitHub installations check returned HTTP ${resp.status}.`,
      };
    }
    const json = (await resp.json()) as {
      installations?: Array<{ id?: number; account?: { login?: string } }>;
    };
    const match = (json.installations ?? []).find((inst) => inst.id === params.installationId);
    if (!match) {
      return {
        verified: false,
        accountLogin: null,
        error: "Authenticated GitHub user does not have access to the requested installation_id.",
      };
    }
    return {
      verified: true,
      accountLogin: match.account?.login ?? null,
      error: null,
    };
  } catch (err) {
    return {
      verified: false,
      accountLogin: null,
      error: sanitizeGitHubErrorText(
        err instanceof Error ? err.message : "Installation verification failed.",
      ),
    };
  }
}

export type WebhookSyncJobType =
  | "INSTALLATION_REFRESH"
  | "REPOSITORY_DISCOVERY"
  | "REPOSITORY_METADATA_SYNC"
  | "BRANCH_REFRESH"
  | "ACCESS_REVOCATION";

export function mapWebhookEventToSyncJobType(
  eventName: string,
  action: string | null,
): WebhookSyncJobType {
  if (eventName === "installation" && (action === "deleted" || action === "suspend")) {
    return "ACCESS_REVOCATION";
  }
  if (eventName === "installation") return "INSTALLATION_REFRESH";
  if (eventName === "installation_repositories") return "REPOSITORY_DISCOVERY";
  if (eventName === "push") return "BRANCH_REFRESH";
  return "REPOSITORY_METADATA_SYNC";
}

export interface WebhookPersistenceRecord {
  readonly deliveryId: string;
  readonly eventName: string;
  readonly action: string | null;
  readonly githubInstallationId: number | null;
  readonly githubRepositoryId: number | null;
  readonly dedupKey: string;
  readonly jobType: WebhookSyncJobType;
}

export interface WebhookPersistenceStore {
  /** Must return "inserted" for a new delivery or "duplicate" on unique delivery_id conflict. */
  insertDeliveryAndEnqueueJob(record: WebhookPersistenceRecord): Promise<"inserted" | "duplicate">;
}

/**
 * Durably records a verified webhook delivery and enqueues its sync job idempotently.
 * Returns PERSISTENCE_FAILED on storage error so HTTP handlers return 503 instead of false 202.
 */
export async function persistWebhookDeliveryAndEnqueue(params: {
  readonly deliveryId: string;
  readonly eventName: string;
  readonly action: string | null;
  readonly githubInstallationId: number | null;
  readonly githubRepositoryId: number | null;
  readonly store: WebhookPersistenceStore;
}): Promise<
  | {
      readonly ok: true;
      readonly duplicate: boolean;
      readonly queued: boolean;
      readonly jobType: WebhookSyncJobType;
    }
  | { readonly ok: false; readonly code: "PERSISTENCE_FAILED"; readonly error: string }
> {
  const jobType = mapWebhookEventToSyncJobType(params.eventName, params.action);
  const dedupKey = `${params.eventName}:${params.githubInstallationId ?? "none"}:${params.githubRepositoryId ?? "none"}:${params.deliveryId}`;
  try {
    const outcome = await params.store.insertDeliveryAndEnqueueJob({
      deliveryId: params.deliveryId,
      eventName: params.eventName,
      action: params.action,
      githubInstallationId: params.githubInstallationId,
      githubRepositoryId: params.githubRepositoryId,
      dedupKey,
      jobType,
    });
    return {
      ok: true,
      duplicate: outcome === "duplicate",
      queued: outcome === "inserted",
      jobType,
    };
  } catch (err) {
    return {
      ok: false,
      code: "PERSISTENCE_FAILED",
      error: sanitizeGitHubErrorText(
        err instanceof Error ? err.message : "Failed to persist webhook delivery.",
      ),
    };
  }
}

export * from "./token-vault.js";
export * from "./index.js";
