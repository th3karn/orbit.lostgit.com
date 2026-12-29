import type { TokenScope } from "./schemas.js";

export const ORBIT_PAT_PREFIX = "orb_pat_";

export interface PersonalAccessTokenRecord {
  readonly id: string;
  readonly userId: string;
  readonly prefix: string;
  readonly tokenHash: string;
  readonly scopes: readonly TokenScope[];
  readonly expiresAt: string;
  readonly revokedAt: string | null;
}

export interface TokenValidationResult {
  readonly valid: boolean;
  readonly code: "OK" | "TOKEN_REVOKED" | "SESSION_EXPIRED" | "FORBIDDEN" | "UNAUTHENTICATED";
  readonly reason: string;
}

export function extractTokenPrefix(plaintextToken: string): string {
  const normalized = plaintextToken.trim();
  if (!normalized.startsWith(ORBIT_PAT_PREFIX)) {
    return "";
  }
  return normalized.slice(0, ORBIT_PAT_PREFIX.length + 8);
}

export function isTokenFormatValid(plaintextToken: string): boolean {
  return /^orb_pat_[A-Za-z0-9_-]{24,128}$/.test(plaintextToken.trim());
}

export function constantTimeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length || a.length === 0) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function evaluateTokenRecord(params: {
  readonly record: PersonalAccessTokenRecord | null;
  readonly presentedHashHex: string;
  readonly requiredScope?: TokenScope;
  readonly now?: Date;
}): TokenValidationResult {
  const { record, presentedHashHex, requiredScope, now = new Date() } = params;
  if (!record) {
    return { valid: false, code: "UNAUTHENTICATED", reason: "Token not found." };
  }
  if (!constantTimeEqualHex(record.tokenHash, presentedHashHex)) {
    return { valid: false, code: "UNAUTHENTICATED", reason: "Invalid token digest." };
  }
  if (record.revokedAt !== null) {
    return {
      valid: false,
      code: "TOKEN_REVOKED",
      reason: "Personal access token has been revoked.",
    };
  }
  if (Date.parse(record.expiresAt) <= now.getTime()) {
    return { valid: false, code: "SESSION_EXPIRED", reason: "Personal access token has expired." };
  }
  if (requiredScope && !record.scopes.includes(requiredScope)) {
    return {
      valid: false,
      code: "FORBIDDEN",
      reason: `Token is missing required scope ${requiredScope}.`,
    };
  }
  return { valid: true, code: "OK", reason: "Valid." };
}
