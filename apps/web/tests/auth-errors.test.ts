import { describe, expect, it } from "vitest";
import {
  classifyOAuthError,
  getSafeAuthErrorMessage,
  parseHashErrorReason,
} from "../src/lib/auth/oauth-errors";

describe("OAuth error classification and sanitization", () => {
  it("maps Supabase GitHub profile errors to a safe static message without leaking raw descriptions", () => {
    const reason = classifyOAuthError({
      error: "server_error",
      errorCode: "unexpected_failure",
      errorDescription: "Error getting user profile from external provider",
    });
    expect(reason).toBe("provider_profile_failed");
    const msg = getSafeAuthErrorMessage(reason);
    expect(msg).not.toContain("unexpected_failure");
    expect(msg).toContain("verified email");
  });

  it("parses browser URL hash fragment errors accurately", () => {
    const reason = parseHashErrorReason(
      "#error=server_error&error_code=unexpected_failure&error_description=Error+getting+user+profile+from+external+provider&sb=",
    );
    expect(reason).toBe("provider_profile_failed");
    expect(parseHashErrorReason("#error=access_denied")).toBe("provider_denied");
    expect(parseHashErrorReason("")).toBeNull();
  });

  it("classifies disabled provider, redirect URI mismatch, PKCE, and expiry errors", () => {
    expect(
      classifyOAuthError({
        errorCode: "validation_failed",
        errorDescription: "Unsupported provider: provider is not enabled",
      }),
    ).toBe("provider_disabled");
    expect(
      classifyOAuthError({
        errorDescription: "The redirect_uri is not associated with this application.",
      }),
    ).toBe("invalid_redirect_uri");
    expect(
      classifyOAuthError({
        errorCode: "bad_oauth_callback",
        errorDescription: "invalid PKCE code verifier",
      }),
    ).toBe("invalid_pkce");
    expect(classifyOAuthError({ errorCode: "otp_expired" })).toBe("expired_code");
    expect(getSafeAuthErrorMessage("raw_attacker_text")).toBe(
      "Authentication could not be completed. Please try again.",
    );
  });
});
