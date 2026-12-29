import { ConnectGitHubSchema } from "@orbit/github";
import { sanitizeRedirectPath } from "@orbit/auth";
import { parseJsonBody, recordAuditEvent } from "@/server/api-context";
import { githubJsonOk, requireGitHubConfiguredAndAuth } from "@/server/github/config";

export async function POST(request: Request) {
  const gate = await requireGitHubConfiguredAndAuth(request);
  if (!gate.ok) return gate.response;
  const { ctx, ghConfig } = gate;

  const body = await parseJsonBody(request, ConnectGitHubSchema, ctx.requestId);
  if (!body.ok) return body.response;

  const returnTo = sanitizeRedirectPath(body.data.returnTo, "/app/github");
  const { generateOAuthStateNonce } = await import("@orbit/github/server");
  const nonce = generateOAuthStateNonce();
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim() || "http://localhost:3000";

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

  // Note: When live Supabase migration 0007 is deployed, persist nonce.hashHex in orbit_private.github_authorization_states.
  return githubJsonOk(
    {
      authorizationUrl,
      operation: body.data.operation,
      stateHashStored: "requires-migration-0007",
      expiresInSeconds: 600,
      note: "Never trust installation_id alone on callback; validate and consume the single-use authorization state server-side.",
    },
    ctx.requestId,
    201,
  );
}
