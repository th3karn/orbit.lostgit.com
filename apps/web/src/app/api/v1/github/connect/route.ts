import { NextResponse } from "next/server";
import { ConnectGitHubSchema } from "@orbit/github";
import { sanitizeRedirectPath } from "@orbit/auth";
import { parseJsonBody, recordAuditEvent } from "@/server/api-context";
import { githubErrorResponse, requireGitHubConfiguredAndAuth } from "@/server/github/config";
import { getTokenVaultConfig } from "@/server/github/credentials";
import { createOrbitAdminClient } from "@/lib/supabase/admin";

export async function POST(request: Request) {
  const gate = await requireGitHubConfiguredAndAuth(request);
  if (!gate.ok) return gate.response;
  const { ctx, ghConfig } = gate;

  const body = await parseJsonBody(request, ConnectGitHubSchema, ctx.requestId);
  if (!body.ok) return body.response;

  // Fail closed when connecting/reauthorizing account if the server-only encryption vault is absent.
  // Supabase GitHub OAuth login remains completely unaffected.
  if (body.data.operation === "connect_account" || body.data.operation === "reauthorize") {
    const vault = await getTokenVaultConfig();
    if (vault.state !== "CONFIGURED") {
      return githubErrorResponse(
        "SERVICE_UNAVAILABLE",
        "GitHub credential vault encryption key is not configured on this server. Account connection is unavailable; Supabase login is unaffected.",
        ctx.requestId,
        { vaultState: vault.state },
      );
    }
  }

  const returnTo = sanitizeRedirectPath(body.data.returnTo, "/app/github");
  const { generateOAuthStateNonce } = await import("@orbit/github/server");
  const nonce = generateOAuthStateNonce();
  const sessionNonce = generateOAuthStateNonce();
  const expiresAtIso = new Date(Date.now() + 600_000).toISOString();

  const admin = createOrbitAdminClient();
  if (!admin) {
    return githubErrorResponse(
      "SERVICE_UNAVAILABLE",
      "Durable database storage is required to issue a single-use GitHub authorization state.",
      ctx.requestId,
    );
  }

  const { error: stateErr } = await admin.rpc("orbit_github_create_state", {
    p_state_hash: nonce.hashHex,
    p_user_id: ctx.user.id,
    p_session_id: sessionNonce.hashHex,
    p_operation: body.data.operation,
    p_organization_id: body.data.organizationId ?? null,
    p_return_to: returnTo,
    p_expires_at: expiresAtIso,
  });

  if (stateErr) {
    return githubErrorResponse(
      "SERVICE_UNAVAILABLE",
      "Failed to persist GitHub authorization state; connection aborted.",
      ctx.requestId,
    );
  }

  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL?.trim() || "http://localhost:3000").replace(
    /\/+$/,
    "",
  );
  const authorizationUrl =
    body.data.operation === "install_app"
      ? `https://github.com/apps/${encodeURIComponent(ghConfig.appSlug ?? "")}/installations/new?state=${encodeURIComponent(nonce.raw)}`
      : `https://github.com/login/oauth/authorize?client_id=${encodeURIComponent(ghConfig.clientId ?? "")}&redirect_uri=${encodeURIComponent(`${siteUrl}/github/callback`)}&state=${encodeURIComponent(nonce.raw)}`;

  await recordAuditEvent({
    actorUserId: ctx.user.id,
    organizationId: body.data.organizationId ?? null,
    eventType: "GITHUB_AUTH_STATE_CREATED",
    targetType: "github_connection",
    requestId: ctx.requestId,
    metadata: { operation: body.data.operation, returnTo },
  });

  const response = NextResponse.json(
    {
      ok: true,
      data: {
        authorizationUrl,
        operation: body.data.operation,
        stateHashStored: true,
        expiresInSeconds: 600,
      },
      requestId: ctx.requestId,
    },
    { status: 201, headers: { "x-request-id": ctx.requestId, "cache-control": "no-store" } },
  );

  // Defense-in-depth HttpOnly state & browser-session cookies bound to this authorization attempt.
  const cookieOptions = {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: siteUrl.startsWith("https://"),
    path: "/",
    maxAge: 600,
  };
  response.cookies.set("orbit_gh_oauth_state", nonce.hashHex, cookieOptions);
  response.cookies.set("orbit_gh_oauth_session", sessionNonce.hashHex, cookieOptions);
  return response;
}
