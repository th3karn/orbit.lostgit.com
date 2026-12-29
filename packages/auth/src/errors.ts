import { z } from "zod";

export const AUTH_ERROR_CODES = [
  "UNAUTHENTICATED",
  "FORBIDDEN",
  "VALIDATION_ERROR",
  "NOT_FOUND",
  "CONFLICT",
  "RATE_LIMITED",
  "SESSION_EXPIRED",
  "MFA_REQUIRED",
  "DEVICE_REVOKED",
  "TOKEN_REVOKED",
  "INVITATION_EXPIRED",
  "SERVICE_UNAVAILABLE",
  "INTERNAL_ERROR",
] as const;

export type AuthErrorCode = (typeof AUTH_ERROR_CODES)[number];

export const AuthErrorCodeSchema = z.enum(AUTH_ERROR_CODES);

export const AUTH_ERROR_HTTP_STATUS: Readonly<Record<AuthErrorCode, number>> = {
  UNAUTHENTICATED: 401,
  SESSION_EXPIRED: 401,
  MFA_REQUIRED: 403,
  FORBIDDEN: 403,
  DEVICE_REVOKED: 403,
  TOKEN_REVOKED: 401,
  VALIDATION_ERROR: 400,
  NOT_FOUND: 404,
  CONFLICT: 409,
  INVITATION_EXPIRED: 410,
  RATE_LIMITED: 429,
  SERVICE_UNAVAILABLE: 503,
  INTERNAL_ERROR: 500,
};

export interface ApiErrorEnvelope {
  readonly ok: false;
  readonly error: {
    readonly code: AuthErrorCode;
    readonly message: string;
    readonly requestId: string;
    readonly details?: Readonly<Record<string, unknown>>;
  };
}

export interface ApiSuccessEnvelope<T> {
  readonly ok: true;
  readonly data: T;
  readonly requestId: string;
}

export type ApiEnvelope<T> = ApiSuccessEnvelope<T> | ApiErrorEnvelope;

export class OrbitAuthError extends Error {
  readonly code: AuthErrorCode;
  readonly httpStatus: number;
  readonly details: Readonly<Record<string, unknown>> | undefined;

  constructor(code: AuthErrorCode, message: string, details?: Readonly<Record<string, unknown>>) {
    super(message);
    this.name = "OrbitAuthError";
    this.code = code;
    this.httpStatus = AUTH_ERROR_HTTP_STATUS[code];
    this.details = details;
  }

  toEnvelope(requestId: string): ApiErrorEnvelope {
    return {
      ok: false,
      error: {
        code: this.code,
        message: this.message,
        requestId,
        ...(this.details ? { details: this.details } : {}),
      },
    };
  }
}

export function createSuccessEnvelope<T>(data: T, requestId: string): ApiSuccessEnvelope<T> {
  return { ok: true, data, requestId };
}

export function createErrorEnvelope(
  code: AuthErrorCode,
  message: string,
  requestId: string,
  details?: Readonly<Record<string, unknown>>,
): ApiErrorEnvelope {
  return {
    ok: false,
    error: {
      code,
      message,
      requestId,
      ...(details ? { details } : {}),
    },
  };
}
