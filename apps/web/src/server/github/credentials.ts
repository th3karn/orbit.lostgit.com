import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@orbit/database";

export function getTokenVaultConfig() {
  return import("@orbit/github/server").then(({ resolveTokenVaultConfig }) =>
    resolveTokenVaultConfig({
      ORBIT_TOKEN_ENCRYPTION_KEY: process.env.ORBIT_TOKEN_ENCRYPTION_KEY,
      ORBIT_TOKEN_ENCRYPTION_KEY_ID: process.env.ORBIT_TOKEN_ENCRYPTION_KEY_ID,
      ORBIT_TOKEN_ENCRYPTION_PREVIOUS_KEYS: process.env.ORBIT_TOKEN_ENCRYPTION_PREVIOUS_KEYS,
    }),
  );
}

/**
 * Encrypts and durably persists GitHub App user access/refresh tokens via service-role-only RPC.
 * Never logs or returns plaintext credentials.
 */
export async function storeGitHubUserCredentials(params: {
  readonly admin: SupabaseClient<Database>;
  readonly userId: string;
  readonly connectionId: string;
  readonly accessToken: string;
  readonly accessTokenExpiresAtIso: string | null;
  readonly refreshToken: string | null;
  readonly refreshTokenExpiresAtIso: string | null;
}): Promise<
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly code: "VAULT_NOT_CONFIGURED" | "VAULT_MISCONFIGURED" | "CREDENTIAL_STORAGE_FAILED";
      readonly message: string;
    }
> {
  const vaultConfig = await getTokenVaultConfig();
  if (vaultConfig.state === "NOT_CONFIGURED") {
    return {
      ok: false,
      code: "VAULT_NOT_CONFIGURED",
      message: vaultConfig.reason,
    };
  }
  if (vaultConfig.state === "MISCONFIGURED") {
    return {
      ok: false,
      code: "VAULT_MISCONFIGURED",
      message: vaultConfig.reason,
    };
  }

  const activeKey = vaultConfig.keys.get(vaultConfig.activeKeyId);
  if (!activeKey) {
    return {
      ok: false,
      code: "VAULT_MISCONFIGURED",
      message: "Active token vault key is unavailable.",
    };
  }

  const { encryptVaultCredential } = await import("@orbit/github/server");
  const accessEnvelope = encryptVaultCredential({
    plaintext: params.accessToken,
    context: {
      userId: params.userId,
      connectionId: params.connectionId,
      credentialKind: "user_access_token_ref",
    },
    activeKeyId: vaultConfig.activeKeyId,
    key: activeKey,
  });

  const rpcClient = params.admin as unknown as {
    rpc(
      fn: string,
      args: Record<string, unknown>,
    ): Promise<{ data: unknown; error: { code?: string; message?: string } | null }>;
  };

  const { error: accessErr } = await rpcClient.rpc("orbit_github_upsert_credential", {
    p_user_id: params.userId,
    p_connection_id: params.connectionId,
    p_credential_kind: "user_access_token_ref",
    p_key_id: vaultConfig.activeKeyId,
    p_ciphertext_envelope: accessEnvelope,
    p_expires_at: params.accessTokenExpiresAtIso,
  });
  if (accessErr) {
    return {
      ok: false,
      code: "CREDENTIAL_STORAGE_FAILED",
      message: "Unable to persist encrypted GitHub access credential.",
    };
  }

  if (params.refreshToken) {
    const refreshEnvelope = encryptVaultCredential({
      plaintext: params.refreshToken,
      context: {
        userId: params.userId,
        connectionId: params.connectionId,
        credentialKind: "user_refresh_token_ref",
      },
      activeKeyId: vaultConfig.activeKeyId,
      key: activeKey,
    });

    const { error: refreshErr } = await rpcClient.rpc("orbit_github_upsert_credential", {
      p_user_id: params.userId,
      p_connection_id: params.connectionId,
      p_credential_kind: "user_refresh_token_ref",
      p_key_id: vaultConfig.activeKeyId,
      p_ciphertext_envelope: refreshEnvelope,
      p_expires_at: params.refreshTokenExpiresAtIso,
    });
    if (refreshErr) {
      return {
        ok: false,
        code: "CREDENTIAL_STORAGE_FAILED",
        message: "Unable to persist encrypted GitHub refresh credential.",
      };
    }
  }

  return { ok: true };
}

/**
 * Loads, decrypts, and (when expiring soon) atomically refreshes the user's GitHub App access token.
 * Enforces refresh lock concurrency control and marks connection REAUTHORIZATION_REQUIRED if revoked.
 */
export async function getValidGitHubUserAccessToken(params: {
  readonly admin: SupabaseClient<Database>;
  readonly userId: string;
  readonly connectionId: string;
  readonly clientId: string;
  readonly clientSecret: string;
  readonly fetchImpl?: typeof fetch;
}): Promise<
  | { readonly ok: true; readonly accessToken: string }
  | {
      readonly ok: false;
      readonly code:
        | "VAULT_NOT_CONFIGURED"
        | "CREDENTIAL_MISSING"
        | "REAUTHORIZATION_REQUIRED"
        | "REFRESH_FAILED"
        | "DECRYPT_FAILED";
      readonly message: string;
    }
> {
  const vaultConfig = await getTokenVaultConfig();
  if (vaultConfig.state !== "CONFIGURED") {
    return {
      ok: false,
      code: "VAULT_NOT_CONFIGURED",
      message: vaultConfig.reason,
    };
  }

  const rpcClient = params.admin as unknown as {
    rpc(
      fn: string,
      args: Record<string, unknown>,
    ): Promise<{ data: unknown; error: { code?: string; message?: string } | null }>;
  };

  const { decryptVaultCredential, isCredentialExpiringSoon, refreshGitHubUserToken } =
    await import("@orbit/github/server");

  const { data: accessRow, error: accessErr } = await rpcClient.rpc(
    "orbit_github_get_active_credential",
    {
      p_user_id: params.userId,
      p_connection_id: params.connectionId,
      p_credential_kind: "user_access_token_ref",
    },
  );
  if (accessErr || !accessRow || typeof accessRow !== "object") {
    return {
      ok: false,
      code: "CREDENTIAL_MISSING",
      message: "No active encrypted GitHub credential found; reconnect your GitHub account.",
    };
  }

  const rec = accessRow as Record<string, unknown>;
  const expiresAt = typeof rec["expires_at"] === "string" ? rec["expires_at"] : null;
  const envelope =
    typeof rec["ciphertext_envelope"] === "string" ? rec["ciphertext_envelope"] : null;
  if (!envelope) {
    return {
      ok: false,
      code: "CREDENTIAL_MISSING",
      message: "Encrypted credential envelope is missing.",
    };
  }

  if (!isCredentialExpiringSoon(expiresAt)) {
    const decrypted = decryptVaultCredential({
      envelope,
      context: {
        userId: params.userId,
        connectionId: params.connectionId,
        credentialKind: "user_access_token_ref",
      },
      keys: vaultConfig.keys,
    });
    if (!decrypted.ok) {
      return {
        ok: false,
        code: "DECRYPT_FAILED",
        message: "Unable to decrypt stored GitHub credential.",
      };
    }
    return { ok: true, accessToken: decrypted.plaintext };
  }

  // Attempt refresh with concurrency lock.
  const { data: lockAcquired } = await rpcClient.rpc("orbit_github_acquire_refresh_lock", {
    p_user_id: params.userId,
    p_connection_id: params.connectionId,
    p_lease_seconds: 30,
  });
  if (lockAcquired !== true) {
    return {
      ok: false,
      code: "REFRESH_FAILED",
      message: "A credential refresh is already in progress; please retry shortly.",
    };
  }

  let released = false;
  try {
    const { data: refreshRow } = await rpcClient.rpc("orbit_github_get_active_credential", {
      p_user_id: params.userId,
      p_connection_id: params.connectionId,
      p_credential_kind: "user_refresh_token_ref",
    });
    const rRec =
      refreshRow && typeof refreshRow === "object" ? (refreshRow as Record<string, unknown>) : null;
    const refreshEnv =
      rRec && typeof rRec["ciphertext_envelope"] === "string" ? rRec["ciphertext_envelope"] : null;
    if (!refreshEnv) {
      await rpcClient.rpc("orbit_github_release_refresh_lock", {
        p_user_id: params.userId,
        p_connection_id: params.connectionId,
        p_new_status: "EXPIRED",
      });
      released = true;
      await params.admin
        .from("github_connections" as never)
        .update({
          connection_status: "REAUTHORIZATION_REQUIRED",
          updated_at: new Date().toISOString(),
        } as never)
        .eq("id", params.connectionId)
        .eq("user_id", params.userId);
      return {
        ok: false,
        code: "REAUTHORIZATION_REQUIRED",
        message: "GitHub access token expired and no refresh token is stored; reconnect GitHub.",
      };
    }

    const decryptedRefresh = decryptVaultCredential({
      envelope: refreshEnv,
      context: {
        userId: params.userId,
        connectionId: params.connectionId,
        credentialKind: "user_refresh_token_ref",
      },
      keys: vaultConfig.keys,
    });
    if (!decryptedRefresh.ok) {
      await rpcClient.rpc("orbit_github_release_refresh_lock", {
        p_user_id: params.userId,
        p_connection_id: params.connectionId,
        p_new_status: "REVOKED",
      });
      released = true;
      return {
        ok: false,
        code: "DECRYPT_FAILED",
        message: "Unable to decrypt GitHub refresh credential.",
      };
    }

    const refreshed = await refreshGitHubUserToken({
      refreshToken: decryptedRefresh.plaintext,
      clientId: params.clientId,
      clientSecret: params.clientSecret,
      ...(params.fetchImpl ? { fetchImpl: params.fetchImpl } : {}),
    });

    if (!refreshed.ok) {
      const nextStatus = refreshed.code === "REAUTHORIZATION_REQUIRED" ? "REVOKED" : "ACTIVE";
      await rpcClient.rpc("orbit_github_release_refresh_lock", {
        p_user_id: params.userId,
        p_connection_id: params.connectionId,
        p_new_status: nextStatus,
      });
      released = true;
      if (refreshed.code === "REAUTHORIZATION_REQUIRED") {
        await params.admin
          .from("github_connections" as never)
          .update({
            connection_status: "REAUTHORIZATION_REQUIRED",
            updated_at: new Date().toISOString(),
          } as never)
          .eq("id", params.connectionId)
          .eq("user_id", params.userId);
      }
      return { ok: false, code: refreshed.code, message: refreshed.error };
    }

    const stored = await storeGitHubUserCredentials({
      admin: params.admin,
      userId: params.userId,
      connectionId: params.connectionId,
      accessToken: refreshed.accessToken,
      accessTokenExpiresAtIso: refreshed.accessTokenExpiresAtIso,
      refreshToken: refreshed.refreshToken ?? decryptedRefresh.plaintext,
      refreshTokenExpiresAtIso: refreshed.refreshTokenExpiresAtIso,
    });
    released = true;
    if (!stored.ok) {
      return { ok: false, code: "REFRESH_FAILED", message: stored.message };
    }

    await params.admin
      .from("github_connections" as never)
      .update({
        connection_status: "CONNECTED",
        last_verified_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      } as never)
      .eq("id", params.connectionId)
      .eq("user_id", params.userId);

    return { ok: true, accessToken: refreshed.accessToken };
  } finally {
    if (!released) {
      await rpcClient
        .rpc("orbit_github_release_refresh_lock", {
          p_user_id: params.userId,
          p_connection_id: params.connectionId,
          p_new_status: "ACTIVE",
        })
        .catch(() => undefined);
    }
  }
}

/**
 * Revokes all encrypted GitHub credentials for a user (optionally scoped to one connection).
 */
export async function revokeGitHubUserCredentials(params: {
  readonly admin: SupabaseClient<Database>;
  readonly userId: string;
  readonly connectionId?: string | null;
}): Promise<{ readonly ok: boolean; readonly revokedCount: number }> {
  const rpcClient = params.admin as unknown as {
    rpc(
      fn: string,
      args: Record<string, unknown>,
    ): Promise<{ data: unknown; error: { code?: string; message?: string } | null }>;
  };

  const { data, error } = await rpcClient.rpc("orbit_github_revoke_user_credentials", {
    p_user_id: params.userId,
    p_connection_id: params.connectionId ?? null,
  });
  if (error) {
    return { ok: false, revokedCount: 0 };
  }
  return { ok: true, revokedCount: typeof data === "number" ? data : 0 };
}
