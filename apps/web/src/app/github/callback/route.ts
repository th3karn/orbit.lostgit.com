import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { sanitizeRedirectPath } from "@orbit/auth";
import { createRequestId, recordAuditEvent } from "@/server/api-context";
import { getGitHubServerConfig } from "@/server/github/config";
import { storeGitHubUserCredentials } from "@/server/github/credentials";
import { createOrbitAdminClient } from "@/lib/supabase/admin";
import { createOrbitServerClient } from "@/lib/supabase/server";

/**
 * GitHub App User Authorization Callback (/github/callback).
 * Validates single-use OAuth state nonce bound to authenticated user, state cookie, AND
 * browser-session cookie; exchanges authorization code server-side; stores AES-256-GCM
 * encrypted credentials BEFORE marking connection CONNECTED.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const requestId = createRequestId(request);
  const config = getGitHubServerConfig();

  const clearCookieRedirect = (targetPath: string) => {
    const resp = NextResponse.redirect(new URL(targetPath, url.origin));
    resp.cookies.delete("orbit_gh_oauth_state");
    resp.cookies.delete("orbit_gh_oauth_session");
    resp.headers.set("cache-control", "no-store");
    return resp;
  };

  if (config.state !== "CONFIGURED" || !config.clientId || !config.clientSecret) {
    return clearCookieRedirect("/app/github/connect?status=not_configured");
  }

  const rawState = url.searchParams.get("state");
  const code = url.searchParams.get("code");
  if (!rawState || !code) {
    return clearCookieRedirect("/app/github/connect?status=invalid_callback");
  }

  const supabase = await createOrbitServerClient();
  const admin = createOrbitAdminClient();
  if (!supabase || !admin) {
    return clearCookieRedirect("/app/github/connect?status=persistence_unavailable");
  }

  const { data: userData, error: userErr } = await supabase.auth.getUser();
  if (userErr || !userData.user) {
    return clearCookieRedirect("/login?next=/app/github/connect");
  }

  const { exchangeGitHubOAuthCode, hashStateNonce, validateAndConsumeOAuthState } =
    await import("@orbit/github/server");

  const cookieStore = await cookies();
  const cookieHash = cookieStore.get("orbit_gh_oauth_state")?.value;
  const sessionCookie = cookieStore.get("orbit_gh_oauth_session")?.value;
  if (!cookieHash || !sessionCookie || cookieHash !== hashStateNonce(rawState)) {
    return clearCookieRedirect("/app/github/connect?status=invalid_state");
  }

  const rpcClient = admin as unknown as {
    rpc(
      fn: string,
      args: Record<string, unknown>,
    ): Promise<{ data: unknown; error: { code?: string; message?: string } | null }>;
  };

  const validation = await validateAndConsumeOAuthState({
    rawState,
    expectedUserId: userData.user.id,
    expectedSessionId: sessionCookie,
    store: {
      async findByHash(stateHash) {
        const { data, error } = await rpcClient.rpc("orbit_github_find_state_v2", {
          p_state_hash: stateHash,
          p_user_id: userData.user.id,
          p_session_id: sessionCookie,
          p_install: false,
        });
        if (error || !data) return null;
        const row = data as Record<string, unknown>;
        return {
          stateHash: String(row["state_hash"]),
          userId: String(row["user_id"]),
          sessionId: typeof row["session_id"] === "string" ? row["session_id"] : null,
          operation: row["operation"] as "connect_account" | "install_app" | "reauthorize",
          organizationId: (row["organization_id"] as string | null) ?? null,
          returnTo: String(row["return_to"] ?? "/app/github"),
          expiresAtIso: String(row["expires_at"]),
          consumedAtIso: (row["consumed_at"] as string | null) ?? null,
        };
      },
      async consumeAtomically(stateHash, consumedAtIso) {
        const { data, error } = await rpcClient.rpc("orbit_github_consume_state_v2", {
          p_state_hash: stateHash,
          p_user_id: userData.user.id,
          p_session_id: sessionCookie,
          p_install: false,
          p_consumed_at: consumedAtIso,
        });
        return !error && data === true;
      },
    },
  });

  if (!validation.ok) {
    return clearCookieRedirect(`/app/github/connect?status=${validation.code.toLowerCase()}`);
  }

  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL?.trim() || url.origin).replace(/\/+$/, "");
  const exchanged = await exchangeGitHubOAuthCode({
    code,
    clientId: config.clientId,
    clientSecret: config.clientSecret,
    redirectUri: `${siteUrl}/github/callback`,
  });

  if (!exchanged.ok) {
    return clearCookieRedirect("/app/github/connect?status=code_exchange_failed");
  }

  let ghProfile: { id: number; login: string; avatar_url?: string | null };
  try {
    const profileResp = await fetch("https://api.github.com/user", {
      method: "GET",
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${exchanged.accessToken}`,
        "X-GitHub-Api-Version": config.apiVersion,
        "User-Agent": "orbit-lostgit",
      },
    });
    if (!profileResp.ok) {
      return clearCookieRedirect("/app/github/connect?status=profile_fetch_failed");
    }
    const parsed = (await profileResp.json()) as {
      id?: unknown;
      login?: unknown;
      avatar_url?: unknown;
    };
    if (typeof parsed.id !== "number" || typeof parsed.login !== "string" || !parsed.login) {
      return clearCookieRedirect("/app/github/connect?status=profile_fetch_failed");
    }
    ghProfile = {
      id: parsed.id,
      login: parsed.login,
      avatar_url: typeof parsed.avatar_url === "string" ? parsed.avatar_url : null,
    };
  } catch {
    return clearCookieRedirect("/app/github/connect?status=profile_fetch_failed");
  }

  // Upsert connection as PENDING first — never report CONNECTED before encrypted credentials persist.
  const nowIso = new Date().toISOString();
  const { data: connRow, error: connErr } = await admin
    .from("github_connections" as never)
    .upsert(
      {
        user_id: userData.user.id,
        github_account_id: ghProfile.id,
        github_login: ghProfile.login,
        github_avatar_url: ghProfile.avatar_url ?? null,
        connection_status: "PENDING",
        last_verified_at: nowIso,
        revoked_at: null,
        updated_at: nowIso,
      } as never,
      { onConflict: "user_id,github_account_id" },
    )
    .select("id")
    .single();

  if (connErr || !connRow) {
    return clearCookieRedirect("/app/github/connect?status=persistence_failed");
  }

  const connectionId = String((connRow as Record<string, unknown>)["id"]);
  const stored = await storeGitHubUserCredentials({
    admin,
    userId: userData.user.id,
    connectionId,
    accessToken: exchanged.accessToken,
    accessTokenExpiresAtIso: exchanged.accessTokenExpiresAtIso,
    refreshToken: exchanged.refreshToken,
    refreshTokenExpiresAtIso: exchanged.refreshTokenExpiresAtIso,
  });

  if (!stored.ok) {
    await admin
      .from("github_connections" as never)
      .update({ connection_status: "FAILED", updated_at: new Date().toISOString() } as never)
      .eq("id", connectionId)
      .eq("user_id", userData.user.id);
    const reason =
      stored.code === "VAULT_NOT_CONFIGURED" || stored.code === "VAULT_MISCONFIGURED"
        ? "vault_not_configured"
        : "credential_storage_failed";
    return clearCookieRedirect(`/app/github/connect?status=${reason}`);
  }

  const { error: activeErr } = await admin
    .from("github_connections" as never)
    .update({
      connection_status: "CONNECTED",
      authorized_at: nowIso,
      last_verified_at: nowIso,
      revoked_at: null,
      updated_at: nowIso,
    } as never)
    .eq("id", connectionId)
    .eq("user_id", userData.user.id);

  if (activeErr) {
    return clearCookieRedirect("/app/github/connect?status=persistence_failed");
  }

  await recordAuditEvent({
    actorUserId: userData.user.id,
    organizationId: validation.record.organizationId,
    eventType: "GITHUB_CONNECTED",
    targetType: "github_connection",
    targetId: connectionId,
    requestId,
    metadata: { githubAccountId: ghProfile.id },
  });

  const target = new URL(
    sanitizeRedirectPath(validation.record.returnTo, "/app/github"),
    url.origin,
  );
  target.searchParams.set("status", "connected");
  return clearCookieRedirect(`${target.pathname}${target.search}${target.hash}`);
}
