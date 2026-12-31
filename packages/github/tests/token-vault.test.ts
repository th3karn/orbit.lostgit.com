import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  decryptVaultCredential,
  encryptVaultCredential,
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
});
