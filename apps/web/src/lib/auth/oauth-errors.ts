/**
 * Pure, browser-safe OAuth error classification and message mapping.
 *
 * SECURITY:
 * - Never renders raw provider error_description text directly (prevents phishing/XSS/leakage).
 * - Maps known Supabase/OAuth error codes and descriptions to safe static reason keys.
 * - Never includes authorization codes, access tokens, or state values in output.
 */
export const AUTH_ERROR_REASONS = [
  "missing_code",
  "invalid_code",
  "expired_code",
  "provider_denied",
  "provider_disabled",
  "invalid_redirect_uri",
  "provider_profile_failed",
  "invalid_pkce",
  "session_expired",
  "cloud_not_configured",
  "exchange_failed",
  "network_error",
  "user_cancelled",
  "invalid_confirmation",
  "verification_failed",
] as const;

export type AuthErrorReason = (typeof AUTH_ERROR_REASONS)[number];

export const AUTH_ERROR_MESSAGES: Readonly<Record<AuthErrorReason, string>> = {
  missing_code: "No authorization code was supplied in the callback URL.",
  invalid_code: "The authorization code is invalid or was already used. Please sign in again.",
  expired_code: "The authorization link expired before sign-in completed. Please try again.",
  provider_denied: "Sign-in was denied by the authentication provider.",
  provider_disabled:
    "This sign-in provider is currently disabled. Try email sign-in or contact support.",
  invalid_redirect_uri:
    "The authentication callback URL is not allowed by the provider configuration.",
  provider_profile_failed:
    "Your profile or email address could not be retrieved from the authentication provider. Ensure your account has a verified email address.",
  invalid_pkce:
    "The sign-in browser check (PKCE) failed. Please start sign-in again in the same tab.",
  session_expired: "Your sign-in session has expired. Please sign in again.",
  cloud_not_configured: "Supabase cloud authentication is not configured in this environment.",
  exchange_failed: "The sign-in session could not be exchanged. The link may have expired.",
  network_error:
    "A network error interrupted authentication. Please check your connection and retry.",
  user_cancelled: "Authentication was cancelled before completion.",
  invalid_confirmation: "The confirmation link is missing required verification parameters.",
  verification_failed: "The verification link is invalid or has already been used.",
};

export function isAuthErrorReason(value: string | null | undefined): value is AuthErrorReason {
  if (!value) return false;
  return (AUTH_ERROR_REASONS as readonly string[]).includes(value);
}

/**
 * Classifies OAuth error parameters into a safe static AuthErrorReason.
 * Accepts query params or URL hash fragment params.
 */
export function classifyOAuthError(params: {
  readonly error?: string | null;
  readonly errorCode?: string | null;
  readonly errorDescription?: string | null;
}): AuthErrorReason {
  const err = (params.error ?? "").trim().toLowerCase();
  const code = (params.errorCode ?? "").trim().toLowerCase();
  const desc = (params.errorDescription ?? "").trim().toLowerCase();

  if (
    code === "provider_disabled" ||
    desc.includes("unsupported provider") ||
    desc.includes("not enabled")
  ) {
    return "provider_disabled";
  }
  if (err === "access_denied" || code === "access_denied") {
    return desc.includes("cancel") ? "user_cancelled" : "provider_denied";
  }
  if (
    desc.includes("getting user profile") ||
    desc.includes("external provider") ||
    desc.includes("error getting user email")
  ) {
    return "provider_profile_failed";
  }
  if (desc.includes("redirect_uri") || desc.includes("redirect uri")) {
    return "invalid_redirect_uri";
  }
  if (code === "bad_oauth_callback" || desc.includes("pkce") || desc.includes("code verifier")) {
    return "invalid_pkce";
  }
  if (desc.includes("expired") || code === "otp_expired") {
    return "expired_code";
  }
  if (desc.includes("invalid") && desc.includes("code")) {
    return "invalid_code";
  }
  if (desc.includes("network") || desc.includes("fetch")) {
    return "network_error";
  }
  if (code === "unexpected_failure" || err === "server_error") {
    return "exchange_failed";
  }
  if (err === "invalid_request" || err === "bad_oauth_state") {
    return "invalid_code";
  }
  return "exchange_failed";
}

export function parseHashErrorReason(rawHash: string): AuthErrorReason | null {
  const trimmed = rawHash.startsWith("#") ? rawHash.slice(1) : rawHash;
  if (!trimmed) return null;
  const params = new URLSearchParams(trimmed);
  const error = params.get("error");
  const errorCode = params.get("error_code");
  const errorDescription = params.get("error_description");
  if (!error && !errorCode && !errorDescription) {
    return null;
  }
  return classifyOAuthError({ error, errorCode, errorDescription });
}

export function getSafeAuthErrorMessage(reason: string | null | undefined): string {
  if (isAuthErrorReason(reason)) {
    return AUTH_ERROR_MESSAGES[reason];
  }
  return "Authentication could not be completed. Please try again.";
}
