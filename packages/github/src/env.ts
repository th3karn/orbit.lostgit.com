export const GITHUB_CONFIG_STATES = [
  "NOT_CONFIGURED",
  "PARTIALLY_CONFIGURED",
  "CONFIGURED",
  "UNAVAILABLE",
  "MISCONFIGURED",
] as const;

export type GitHubConfigState = (typeof GITHUB_CONFIG_STATES)[number];

export const DEFAULT_GITHUB_API_VERSION = "2022-11-28";

export interface GitHubAppEnvStatus {
  readonly state: GitHubConfigState;
  readonly apiVersion: string;
  readonly appSlug: string | null;
  readonly missing: readonly string[];
  readonly issues: readonly string[];
}

export interface GitHubAppServerConfig extends GitHubAppEnvStatus {
  readonly appId: string | null;
  readonly clientId: string | null;
  readonly clientSecret: string | null;
  readonly privateKey: string | null;
  readonly webhookSecret: string | null;
}

const REQUIRED_KEYS = [
  "GITHUB_APP_ID",
  "GITHUB_APP_SLUG",
  "GITHUB_APP_CLIENT_ID",
  "GITHUB_APP_CLIENT_SECRET",
  "GITHUB_APP_PRIVATE_KEY",
  "GITHUB_APP_WEBHOOK_SECRET",
] as const;

export function normalizePrivateKeyPem(raw: string | undefined): string | null {
  let value = raw?.trim();
  if (!value) {
    return null;
  }
  // Strip matching surrounding quotes when pasted from .env files into dashboards.
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    value = value.slice(1, -1).trim();
  }
  const normalized = value
    .replace(/\\r\\n/g, "\n")
    .replace(/\r\n/g, "\n")
    .replace(/\\n/g, "\n");
  const isPkcs8 =
    normalized.includes("-----BEGIN PRIVATE KEY-----") &&
    normalized.includes("-----END PRIVATE KEY-----");
  const isPkcs1Rsa =
    normalized.includes("-----BEGIN RSA PRIVATE KEY-----") &&
    normalized.includes("-----END RSA PRIVATE KEY-----");
  if (!isPkcs8 && !isPkcs1Rsa) {
    return null;
  }
  return normalized;
}

/**
 * Resolves GitHub App server configuration WITHOUT printing or returning secret values in status.
 */
export function resolveGitHubAppEnv(
  env: Readonly<Record<string, string | undefined>>,
): GitHubAppServerConfig {
  const apiVersion = env["GITHUB_API_VERSION"]?.trim() || DEFAULT_GITHUB_API_VERSION;
  const appId = env["GITHUB_APP_ID"]?.trim() || null;
  const appSlug = env["GITHUB_APP_SLUG"]?.trim() || null;
  const clientId = env["GITHUB_APP_CLIENT_ID"]?.trim() || null;
  const clientSecret = env["GITHUB_APP_CLIENT_SECRET"]?.trim() || null;
  const rawPrivateKey = env["GITHUB_APP_PRIVATE_KEY"];
  const privateKey = normalizePrivateKeyPem(rawPrivateKey);
  const webhookSecret = env["GITHUB_APP_WEBHOOK_SECRET"]?.trim() || null;

  const issues: string[] = [];
  for (const forbidden of [
    "NEXT_PUBLIC_GITHUB_APP_PRIVATE_KEY",
    "NEXT_PUBLIC_GITHUB_APP_CLIENT_SECRET",
    "NEXT_PUBLIC_GITHUB_APP_WEBHOOK_SECRET",
  ]) {
    if (env[forbidden]?.trim()) {
      issues.push(`${forbidden} must never be exposed via NEXT_PUBLIC_*.`);
    }
  }

  const values: Record<(typeof REQUIRED_KEYS)[number], string | null> = {
    GITHUB_APP_ID: appId,
    GITHUB_APP_SLUG: appSlug,
    GITHUB_APP_CLIENT_ID: clientId,
    GITHUB_APP_CLIENT_SECRET: clientSecret,
    GITHUB_APP_PRIVATE_KEY: rawPrivateKey?.trim() || null,
    GITHUB_APP_WEBHOOK_SECRET: webhookSecret,
  };

  const missing = REQUIRED_KEYS.filter((k) => !values[k]);

  if (issues.length > 0) {
    return {
      state: "MISCONFIGURED",
      apiVersion,
      appSlug: null,
      missing,
      issues,
      appId: null,
      clientId: null,
      clientSecret: null,
      privateKey: null,
      webhookSecret: null,
    };
  }

  if (missing.length === REQUIRED_KEYS.length) {
    return {
      state: "NOT_CONFIGURED",
      apiVersion,
      appSlug: null,
      missing,
      issues: [],
      appId: null,
      clientId: null,
      clientSecret: null,
      privateKey: null,
      webhookSecret: null,
    };
  }

  if (rawPrivateKey?.trim() && !privateKey) {
    issues.push("GITHUB_APP_PRIVATE_KEY does not appear to be a valid PEM private key.");
  }
  if (appId && !/^\d+$/.test(appId)) {
    issues.push("GITHUB_APP_ID must be a numeric GitHub App identifier.");
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(apiVersion)) {
    issues.push("GITHUB_API_VERSION must use YYYY-MM-DD format (e.g., 2022-11-28).");
  }

  if (issues.length > 0) {
    return {
      state: "MISCONFIGURED",
      apiVersion,
      appSlug: null,
      missing,
      issues,
      appId: null,
      clientId: null,
      clientSecret: null,
      privateKey: null,
      webhookSecret: null,
    };
  }

  if (missing.length > 0) {
    return {
      state: "PARTIALLY_CONFIGURED",
      apiVersion,
      appSlug,
      missing,
      issues: [],
      appId,
      clientId,
      clientSecret,
      privateKey,
      webhookSecret,
    };
  }

  return {
    state: "CONFIGURED",
    apiVersion,
    appSlug,
    missing: [],
    issues: [],
    appId,
    clientId,
    clientSecret,
    privateKey,
    webhookSecret,
  };
}

export function toPublicGitHubEnvStatus(config: GitHubAppServerConfig): GitHubAppEnvStatus {
  return {
    state: config.state,
    apiVersion: config.apiVersion,
    appSlug: config.appSlug,
    missing: config.missing,
    issues: config.issues,
  };
}

export function describeGitHubConfigState(state: GitHubConfigState): string {
  switch (state) {
    case "NOT_CONFIGURED":
      return "Orbit GitHub App is not configured in this environment. Set server-only GITHUB_APP_* variables to connect repositories. Local Orbit CLI and Desktop scanning remain fully available.";
    case "PARTIALLY_CONFIGURED":
      return "Orbit GitHub App is missing one or more required server-only environment variables.";
    case "CONFIGURED":
      return "Orbit GitHub App configuration is complete.";
    case "UNAVAILABLE":
      return "GitHub API is temporarily unavailable. Retry later; local tooling is unaffected.";
    case "MISCONFIGURED":
      return "Orbit GitHub App configuration is invalid. Review server environment variables without exposing secrets.";
  }
}
