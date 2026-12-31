/**
 * Server-only AES-256-GCM encrypted envelope for short-lived GitHub user credentials.
 * Uses strictly authenticated encryption (AEAD) bound to tenant/connection/kind AAD so
 * ciphertext cannot be replayed across users, connections, or credential types.
 *
 * SECURITY:
 * - Never generates a fallback key when ORBIT_TOKEN_ENCRYPTION_KEY is missing.
 * - Never logs, returns, or embeds plaintext tokens in thrown error messages.
 * - Keys must be 32-byte (256-bit) base64 or hex strings supplied via server-only secrets.
 */
import crypto from "node:crypto";

export type VaultCredentialKind = "user_access_token_ref" | "user_refresh_token_ref";

export interface VaultEnvelopeContext {
  readonly userId: string;
  readonly connectionId: string;
  readonly credentialKind: VaultCredentialKind;
}

export type TokenVaultConfigResult =
  | {
      readonly state: "CONFIGURED";
      readonly activeKeyId: string;
      readonly keys: ReadonlyMap<string, Buffer>;
    }
  | { readonly state: "NOT_CONFIGURED"; readonly reason: string }
  | { readonly state: "MISCONFIGURED"; readonly reason: string };

const KEY_ID_PATTERN = /^[a-zA-Z0-9_-]{1,32}$/;
const ENVELOPE_PREFIX = "v1";
const IV_BYTES = 12;
const KEY_BYTES = 32;
const AUTH_TAG_BYTES = 16;

function parseKeyBytes(raw: string): Buffer | null {
  const trimmed = raw.trim();
  if (/^[0-9a-f]{64}$/i.test(trimmed)) {
    return Buffer.from(trimmed, "hex");
  }
  if (/^[A-Za-z0-9+/=_-]{43,44}$/.test(trimmed)) {
    const normalized = trimmed.replace(/-/g, "+").replace(/_/g, "/");
    const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
    const buf = Buffer.from(padded, "base64");
    return buf.length === KEY_BYTES ? buf : null;
  }
  return null;
}

/**
 * Resolves the active encryption key and optional rotation keys from server-only env vars.
 * - ORBIT_TOKEN_ENCRYPTION_KEY: 32-byte key (64 hex chars or base64/base64url)
 * - ORBIT_TOKEN_ENCRYPTION_KEY_ID: optional key identifier (default "k1")
 * - ORBIT_TOKEN_ENCRYPTION_PREVIOUS_KEYS: optional comma-separated "keyId:encodedKey" entries
 */
export function resolveTokenVaultConfig(
  env: Readonly<Record<string, string | undefined>>,
): TokenVaultConfigResult {
  const rawPrimary = env["ORBIT_TOKEN_ENCRYPTION_KEY"]?.trim();
  if (!rawPrimary) {
    return {
      state: "NOT_CONFIGURED",
      reason: "ORBIT_TOKEN_ENCRYPTION_KEY is not configured on this server.",
    };
  }

  const activeKeyId = env["ORBIT_TOKEN_ENCRYPTION_KEY_ID"]?.trim() || "k1";
  if (!KEY_ID_PATTERN.test(activeKeyId)) {
    return {
      state: "MISCONFIGURED",
      reason: "ORBIT_TOKEN_ENCRYPTION_KEY_ID must match [a-zA-Z0-9_-]{1,32}.",
    };
  }

  const primaryBytes = parseKeyBytes(rawPrimary);
  if (!primaryBytes) {
    return {
      state: "MISCONFIGURED",
      reason: "ORBIT_TOKEN_ENCRYPTION_KEY must decode to exactly 32 bytes (hex or base64).",
    };
  }

  const keys = new Map<string, Buffer>([[activeKeyId, primaryBytes]]);

  const rawPrevious = env["ORBIT_TOKEN_ENCRYPTION_PREVIOUS_KEYS"]?.trim();
  if (rawPrevious) {
    for (const entry of rawPrevious.split(",")) {
      const sep = entry.indexOf(":");
      if (sep <= 0) {
        return {
          state: "MISCONFIGURED",
          reason: "ORBIT_TOKEN_ENCRYPTION_PREVIOUS_KEYS entries must use keyId:key format.",
        };
      }
      const keyId = entry.slice(0, sep).trim();
      const encoded = entry.slice(sep + 1).trim();
      if (!KEY_ID_PATTERN.test(keyId)) {
        return {
          state: "MISCONFIGURED",
          reason: "Previous encryption key ID must match [a-zA-Z0-9_-]{1,32}.",
        };
      }
      const buf = parseKeyBytes(encoded);
      if (!buf) {
        return {
          state: "MISCONFIGURED",
          reason: `Previous encryption key '${keyId}' must decode to exactly 32 bytes.`,
        };
      }
      if (!keys.has(keyId)) {
        keys.set(keyId, buf);
      }
    }
  }

  return { state: "CONFIGURED", activeKeyId, keys };
}

function buildAad(ctx: VaultEnvelopeContext): Buffer {
  if (!ctx.userId || !ctx.connectionId) {
    throw new Error("Vault context requires non-empty userId and connectionId.");
  }
  return Buffer.from(
    `${ENVELOPE_PREFIX}|${ctx.userId}|${ctx.connectionId}|${ctx.credentialKind}`,
    "utf8",
  );
}

/**
 * Encrypts a credential string using AES-256-GCM bound to tenant/connection/kind AAD.
 * Returns an opaque envelope string: `v1:<keyId>:<ivB64Url>:<authTagB64Url>:<cipherB64Url>`.
 */
export function encryptVaultCredential(params: {
  readonly plaintext: string;
  readonly context: VaultEnvelopeContext;
  readonly activeKeyId: string;
  readonly key: Buffer;
}): string {
  if (!params.plaintext) {
    throw new Error("Cannot encrypt an empty credential.");
  }
  if (params.key.length !== KEY_BYTES) {
    throw new Error("Vault encryption key must be exactly 32 bytes.");
  }
  if (!KEY_ID_PATTERN.test(params.activeKeyId)) {
    throw new Error("Vault key ID contains unsupported characters.");
  }

  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv("aes-256-gcm", params.key, iv, {
    authTagLength: AUTH_TAG_BYTES,
  });
  cipher.setAAD(buildAad(params.context));

  const ciphertext = Buffer.concat([cipher.update(params.plaintext, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return [
    ENVELOPE_PREFIX,
    params.activeKeyId,
    iv.toString("base64url"),
    authTag.toString("base64url"),
    ciphertext.toString("base64url"),
  ].join(":");
}

/**
 * Decrypts and authenticates a vault envelope using the provided key ring and AAD context.
 * Rejects tampered envelopes, unknown key IDs, and mismatched user/connection/kind contexts.
 */
export function decryptVaultCredential(params: {
  readonly envelope: string;
  readonly context: VaultEnvelopeContext;
  readonly keys: ReadonlyMap<string, Buffer>;
}):
  | { readonly ok: true; readonly keyId: string; readonly plaintext: string }
  | {
      readonly ok: false;
      readonly code: "MALFORMED_ENVELOPE" | "UNKNOWN_KEY_ID" | "AUTHENTICATION_FAILED";
    } {
  const parts = params.envelope.split(":");
  if (parts.length !== 5 || parts[0] !== ENVELOPE_PREFIX) {
    return { ok: false, code: "MALFORMED_ENVELOPE" };
  }

  const [, keyId, ivB64, tagB64, cipherB64] = parts;
  if (!keyId || !ivB64 || !tagB64 || !cipherB64 || !KEY_ID_PATTERN.test(keyId)) {
    return { ok: false, code: "MALFORMED_ENVELOPE" };
  }

  const key = params.keys.get(keyId);
  if (!key || key.length !== KEY_BYTES) {
    return { ok: false, code: "UNKNOWN_KEY_ID" };
  }

  let iv: Buffer;
  let authTag: Buffer;
  let ciphertext: Buffer;
  try {
    iv = Buffer.from(ivB64, "base64url");
    authTag = Buffer.from(tagB64, "base64url");
    ciphertext = Buffer.from(cipherB64, "base64url");
  } catch {
    return { ok: false, code: "MALFORMED_ENVELOPE" };
  }

  if (iv.length !== IV_BYTES || authTag.length !== AUTH_TAG_BYTES || ciphertext.length === 0) {
    return { ok: false, code: "MALFORMED_ENVELOPE" };
  }

  try {
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv, {
      authTagLength: AUTH_TAG_BYTES,
    });
    decipher.setAAD(buildAad(params.context));
    decipher.setAuthTag(authTag);
    const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString(
      "utf8",
    );
    return { ok: true, keyId, plaintext };
  } catch {
    return { ok: false, code: "AUTHENTICATION_FAILED" };
  }
}
