export interface AuthorizationStateRecord {
  readonly id: string;
  readonly userId: string;
  readonly sessionId: string;
  readonly operation: "connect_account" | "install_app" | "reauthorize";
  readonly organizationId: string | null;
  readonly returnTo: string;
  readonly expiresAt: string;
  readonly consumedAt: string | null;
}

export interface AuthorizationStateCheckResult {
  readonly valid: boolean;
  readonly reason: string;
}

/**
 * Pure validation guard for single-use GitHub authorization state nonces.
 */
export function validateAuthorizationStateRecord(params: {
  readonly record: AuthorizationStateRecord | null;
  readonly currentUserId: string;
  readonly now?: Date;
}): AuthorizationStateCheckResult {
  const { record, currentUserId, now = new Date() } = params;
  if (!record) {
    return { valid: false, reason: "Authorization state was not found." };
  }
  if (record.consumedAt !== null) {
    return { valid: false, reason: "Authorization state has already been consumed." };
  }
  if (Date.parse(record.expiresAt) <= now.getTime()) {
    return { valid: false, reason: "Authorization state has expired." };
  }
  if (record.userId !== currentUserId) {
    return { valid: false, reason: "Authorization state does not belong to the signed-in user." };
  }
  return { valid: true, reason: "Valid." };
}

export function isSensitiveRepoFilePath(repoPath: string): boolean {
  const base = repoPath.split("/").pop() ?? repoPath;
  return (
    /^\.env(?:\.(?!example$|sample$|template$).+)?$/i.test(base) ||
    /^\.npmrc$/i.test(base) ||
    /^\.yarnrc(?:\.yml)?$/i.test(base) ||
    /\.(pem|key|p12|pfx|crt|sqlite|sqlite3|db)$/i.test(base) ||
    /id_(rsa|ed25519|ecdsa)/i.test(base) ||
    /(?:^|\/)secrets?\.(json|ya?ml|toml)$/i.test(repoPath)
  );
}

export function sanitizeGitHubErrorText(raw: string): string {
  return raw
    .replace(/gh[pousr]_[A-Za-z0-9_]+/g, "[REDACTED_GITHUB_TOKEN]")
    .replace(/github_pat_[A-Za-z0-9_]+/g, "[REDACTED_GITHUB_PAT]")
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [REDACTED]");
}
