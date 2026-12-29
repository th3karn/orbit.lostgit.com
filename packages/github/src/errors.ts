import { z } from "zod";

export const GITHUB_ERROR_CODES = [
  "GITHUB_NOT_CONFIGURED",
  "GITHUB_NOT_CONNECTED",
  "INSTALLATION_REQUIRED",
  "INSTALLATION_PENDING",
  "INSTALLATION_SUSPENDED",
  "INSTALLATION_REVOKED",
  "REPOSITORY_ACCESS_DENIED",
  "REPOSITORY_UNAVAILABLE",
  "BRANCH_NOT_FOUND",
  "COMMIT_NOT_FOUND",
  "RATE_LIMITED",
  "SYNC_PENDING",
  "SYNC_FAILED",
  "ANALYSIS_PARTIAL",
  "IMPORT_CONFLICT",
  "REAUTHORIZATION_REQUIRED",
  "SERVICE_UNAVAILABLE",
  "INVALID_WEBHOOK_SIGNATURE",
  "VALIDATION_ERROR",
  "UNAUTHENTICATED",
  "FORBIDDEN",
] as const;

export type GitHubErrorCode = (typeof GITHUB_ERROR_CODES)[number];
export const GitHubErrorCodeSchema = z.enum(GITHUB_ERROR_CODES);

export const GITHUB_ERROR_HTTP_STATUS: Readonly<Record<GitHubErrorCode, number>> = {
  GITHUB_NOT_CONFIGURED: 503,
  GITHUB_NOT_CONNECTED: 403,
  INSTALLATION_REQUIRED: 403,
  INSTALLATION_PENDING: 409,
  INSTALLATION_SUSPENDED: 403,
  INSTALLATION_REVOKED: 403,
  REPOSITORY_ACCESS_DENIED: 403,
  REPOSITORY_UNAVAILABLE: 404,
  BRANCH_NOT_FOUND: 404,
  COMMIT_NOT_FOUND: 404,
  RATE_LIMITED: 429,
  SYNC_PENDING: 202,
  SYNC_FAILED: 502,
  ANALYSIS_PARTIAL: 206,
  IMPORT_CONFLICT: 409,
  REAUTHORIZATION_REQUIRED: 401,
  SERVICE_UNAVAILABLE: 503,
  INVALID_WEBHOOK_SIGNATURE: 401,
  VALIDATION_ERROR: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
};

export class GitHubIntegrationError extends Error {
  readonly code: GitHubErrorCode;
  readonly httpStatus: number;
  readonly retryAfterSeconds: number | undefined;

  constructor(code: GitHubErrorCode, message: string, retryAfterSeconds?: number) {
    super(message);
    this.name = "GitHubIntegrationError";
    this.code = code;
    this.httpStatus = GITHUB_ERROR_HTTP_STATUS[code];
    this.retryAfterSeconds = retryAfterSeconds;
  }
}
