import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { sanitizeRedirectPath } from "@orbit/auth";
import { getGitHubServerConfig } from "@/server/github/config";
import { createOrbitAdminClient } from "@/lib/supabase/admin";
import { createOrbitServerClient } from "@/lib/supabase/server";

/**
 * GitHub App User Authorization Callback (/github/callback).
 * Validates single-use OAuth state nonce bound to the authenticated user AND browser cookie,
 * exchanges authorization code server-side, and never leaks tokens in URLs or logs.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const config = getGitHubServerConfig();

  const clearCookieRedirect = (targetPath: string) => {
    const resp = NextResponse.redirect(new URL(targetPath, url.origin));
    resp.cookies.delete("orbit_gh_oauth_state");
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

  // Defense-in-depth: state cookie must match presented state hash when cookie exists.
  const cookieStore = await cookies();
  const cookieHash = cookieStore.get("orbit_gh_oauth_state")?.value;
  if (!cookieHash || cookieHash !== hashStateNonce(rawState)) {
    return clearCookieRedirect("/app/github/connect?status=invalid_state");
  }

  const validation = await validateAndConsumeOAuthState({
    rawState,
    expectedUserId: userData.user.id,
    store: {
      async findByHash(stateHash) {
        const { data, error } = await admin.rpc(
          "orbit_github_find_state" as never,
          {
            p_state_hash: stateHash,
            p_user_id: userData.user.id,
            p_install: false,
          } as never,
        );
        if (error || !data) return null;
        const row = data as Record<string, unknown>;
        return {
          stateHash: String(row["state_hash"]),
          userId: String(row["user_id"]),
          operation: row["operation"] as "connect_account" | "install_app" | "reauthorize",
          organizationId: (row["organization_id"] as string | null) ?? null,
          returnTo: String(row["return_to"] ?? "/app/github"),
          expiresAtIso: String(row["expires_at"]),
          consumedAtIso: (row["consumed_at"] as string | null) ?? null,
        };
      },
      async consumeAtomically(stateHash, consumedAtIso) {
        const { data, error } = await admin.rpc(
          "orbit_github_consume_state" as never,
          {
            p_state_hash: stateHash,
            p_user_id: userData.user.id,
            p_install: false,
            p_consumed_at: consumedAtIso,
          } as never,
        );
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

  // Fetch authenticated GitHub account metadata server-side using the freshly exchanged token.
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

  // Record connection metadata matching 0007_github_integration.sql without exposing access tokens.
  const nowIso = new Date().toISOString();
  const { error: connErr } = await admin.from("github_connections" as never).upsert(
    {
      user_id: userData.user.id,
      github_account_id: ghProfile.id,
      github_login: ghProfile.login,
      github_avatar_url: ghProfile.avatar_url ?? null,
      connection_status: "CONNECTED",
      authorized_at: nowIso,
      last_verified_at: nowIso,
      revoked_at: null,
      updated_at: nowIso,
    } as never,
    { onConflict: "user_id,github_account_id" },
  );
  if (connErr) {
    return clearCookieRedirect("/app/github/connect?status=persistence_failed");
  }

  const target = new URL(
    sanitizeRedirectPath(validation.record.returnTo, "/app/github"),
    url.origin,
  );
  target.searchParams.set("status", "connected");
  return clearCookieRedirect(`${target.pathname}${target.search}${target.hash}`);
}
