import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  decryptVaultCredential,
  encryptVaultCredential,
  isCredentialExpiringSoon,
  refreshGitHubUserToken,
  resolveTokenVaultConfig,
} from "../src/token-vault.js";

const KEY_1 = crypto.randomBytes(32);
const KEY_2 = crypto.randomBytes(32);

describe("@orbit/github/server AES-256-GCM token vault", () => {
  it("fails closed when ORBIT_TOKEN_ENCRYPTION_KEY is missing or malformed", () => {
    expect(resolveTokenVaultConfig({}).state).toBe("NOT_CONFIGURED");
    expect(resolveTokenVaultConfig({ ORBIT_TOKEN_ENCRYPTION_KEY: "short" }).state).toBe(
      "MISCONFIGURED",
    );
    expect(
      resolveTokenVaultConfig({
        ORBIT_TOKEN_ENCRYPTION_KEY: KEY_1.toString("hex"),
        ORBIT_TOKEN_ENCRYPTION_KEY_ID: "bad key id!",
      }).state,
    ).toBe("MISCONFIGURED");
    expect(
      resolveTokenVaultConfig({
        ORBIT_TOKEN_ENCRYPTION_KEY: KEY_1.toString("base64url"),
        ORBIT_TOKEN_ENCRYPTION_PREVIOUS_KEYS: "old-bad-format",
      }).state,
    ).toBe("MISCONFIGURED");

    const cfg = resolveTokenVaultConfig({
      ORBIT_TOKEN_ENCRYPTION_KEY: KEY_2.toString("hex"),
      ORBIT_TOKEN_ENCRYPTION_KEY_ID: "k2",
      ORBIT_TOKEN_ENCRYPTION_PREVIOUS_KEYS: `k1:${KEY_1.toString("base64")}`,
    });
    expect(cfg.state).toBe("CONFIGURED");
    if (cfg.state === "CONFIGURED") {
      expect(cfg.activeKeyId).toBe("k2");
      expect(cfg.keys.size).toBe(2);
    }
  });

  it("encrypts and decrypts credentials with AAD binding and supports key rotation", () => {
    const ctx = {
      userId: "11111111-1111-4111-8111-111111111111",
      connectionId: "22222222-2222-4222-8222-222222222222",
      credentialKind: "user_access_token_ref" as const,
    };
    const secret = "ghu_example_test_token_value_123456";

    const envelope = encryptVaultCredential({
      plaintext: secret,
      context: ctx,
      activeKeyId: "k1",
      key: KEY_1,
    });
    expect(envelope.startsWith("v1:k1:")).toBe(true);
    expect(envelope).not.toContain(secret);

    const keyRing = new Map<string, Buffer>([
      ["k1", KEY_1],
      ["k2", KEY_2],
    ]);
    const ok = decryptVaultCredential({ envelope, context: ctx, keys: keyRing });
    expect(ok).toEqual({ ok: true, keyId: "k1", plaintext: secret });

    // Cross-user replay MUST fail authentication.
    expect(
      decryptVaultCredential({
        envelope,
        context: { ...ctx, userId: "33333333-3333-4333-8333-333333333333" },
        keys: keyRing,
      }),
    ).toEqual({ ok: false, code: "AUTHENTICATION_FAILED" });

    // Cross-connection replay MUST fail authentication.
    expect(
      decryptVaultCredential({
        envelope,
        context: { ...ctx, connectionId: "44444444-4444-4444-8444-444444444444" },
        keys: keyRing,
      }),
    ).toEqual({ ok: false, code: "AUTHENTICATION_FAILED" });

    // Credential kind mismatch MUST fail authentication.
    expect(
      decryptVaultCredential({
        envelope,
        context: { ...ctx, credentialKind: "user_refresh_token_ref" },
        keys: keyRing,
      }),
    ).toEqual({ ok: false, code: "AUTHENTICATION_FAILED" });

    // Unknown key ID fails closed.
    expect(
      decryptVaultCredential({
        envelope,
        context: ctx,
        keys: new Map([["k2", KEY_2]]),
      }),
    ).toEqual({ ok: false, code: "UNKNOWN_KEY_ID" });

    // Tampered ciphertext fails authentication.
    const parts = envelope.split(":");
    // Change a byte directly: the final base64url character can contain unused bits.
    const ciphertext = Buffer.from(parts[4]!, "base64url");
    ciphertext[0] = ciphertext[0]! ^ 1;
    parts[4] = ciphertext.toString("base64url");
    const tampered = parts.join(":");
    expect(decryptVaultCredential({ envelope: tampered, context: ctx, keys: keyRing })).toEqual({
      ok: false,
      code: "AUTHENTICATION_FAILED",
    });

    // Malformed envelopes rejected cleanly.
    expect(decryptVaultCredential({ envelope: "plaintext", context: ctx, keys: keyRing })).toEqual({
      ok: false,
      code: "MALFORMED_ENVELOPE",
    });
  });

  it("detects expiring credentials and handles token refresh rotation & revoked grants", async () => {
    const now = Date.parse("2027-01-01T00:00:00.000Z");
    expect(isCredentialExpiringSoon(null, now)).toBe(false);
    expect(isCredentialExpiringSoon("invalid-date", now)).toBe(true);
    expect(isCredentialExpiringSoon(new Date(now + 60_000).toISOString(), now)).toBe(true);
    expect(isCredentialExpiringSoon(new Date(now + 300_000).toISOString(), now)).toBe(false);

    const okFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          access_token: "ghu_new_access",
          refresh_token: "ghr_new_refresh",
          expires_in: 28800,
          refresh_token_expires_in: 15897600,
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );

    const ok = await refreshGitHubUserToken({
      refreshToken: "ghr_old",
      clientId: "cid",
      clientSecret: "csec",
      nowMs: now,
      fetchImpl: okFetch,
    });
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.accessToken).toBe("ghu_new_access");
      expect(ok.refreshToken).toBe("ghr_new_refresh");
      expect(ok.accessTokenExpiresAtIso).toBe(new Date(now + 28_800_000).toISOString());
    }

    const revokedFetch: typeof fetch = async () =>
      new Response(JSON.stringify({ error: "bad_refresh_token" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    const revoked = await refreshGitHubUserToken({
      refreshToken: "ghr_revoked",
      clientId: "cid",
      clientSecret: "csec",
      fetchImpl: revokedFetch,
    });
    expect(revoked.ok).toBe(false);
    if (!revoked.ok) {
      expect(revoked.code).toBe("REAUTHORIZATION_REQUIRED");
      expect(revoked.retryable).toBe(false);
    }

    let attempts = 0;
    const flakyFetch: typeof fetch = async () => {
      attempts++;
      return new Response("upstream error", { status: 502 });
    };
    const failed = await refreshGitHubUserToken({
      refreshToken: "ghr_ok",
      clientId: "cid",
      clientSecret: "csec",
      maxRetries: 1,
      fetchImpl: flakyFetch,
    });
    expect(attempts).toBe(2);
    expect(failed.ok).toBe(false);
    if (!failed.ok) {
      expect(failed.code).toBe("REFRESH_FAILED");
      expect(failed.retryable).toBe(true);
    }
  });
});
