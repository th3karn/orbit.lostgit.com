import { createOrbitAdminClient } from "@/lib/supabase/admin";
import { recordAuditEvent } from "@/server/api-context";
import {
  githubErrorResponse,
  githubJsonOk,
  requireGitHubConfiguredAndAuth,
} from "@/server/github/config";

/**
 * Disconnects the authenticated user's Orbit GitHub connection records and revokes active bindings.
 * Returns 503 if durable persistence is unavailable or fails — never returns fake disconnected:true.
 */
export async function POST(request: Request) {
  const gate = await requireGitHubConfiguredAndAuth(request);
  if (!gate.ok) return gate.response;
  const { ctx } = gate;

  const admin = createOrbitAdminClient();
  if (!admin) {
    return githubErrorResponse(
      "SERVICE_UNAVAILABLE",
      "Durable database persistence is unavailable; GitHub connection was not modified.",
      ctx.requestId,
    );
  }

  const nowIso = new Date().toISOString();
  const { error: connErr } = await admin
    .from("github_connections" as never)
    .update({ connection_status: "DISCONNECTED", revoked_at: nowIso, updated_at: nowIso } as never)
    .eq("user_id", ctx.user.id)
    .neq("connection_status", "DISCONNECTED");

  if (connErr) {
    return githubErrorResponse(
      "SERVICE_UNAVAILABLE",
      "Failed to disconnect GitHub connection record.",
      ctx.requestId,
    );
  }

  const { error: bindErr } = await admin
    .from("github_installation_bindings" as never)
    .update({ status: "REVOKED" } as never)
    .eq("user_id", ctx.user.id)
    .eq("status", "ACTIVE");

  if (bindErr) {
    return githubErrorResponse(
      "SERVICE_UNAVAILABLE",
      "Connection marked disconnected, but failed to revoke active installation bindings.",
      ctx.requestId,
    );
  }

  const { invalidateInstallationTokenCacheForPrefix } = await import("@orbit/github/server");
  const cacheEntriesRemoved = invalidateInstallationTokenCacheForPrefix(`${ctx.user.id}:`);

  await recordAuditEvent({
    actorUserId: ctx.user.id,
    eventType: "GITHUB_DISCONNECTED",
    targetType: "github_connection",
    requestId: ctx.requestId,
    metadata: {
      cacheEntriesRemoved,
      note: "Does not automatically uninstall the GitHub App on GitHub.com.",
    },
  });

  return githubJsonOk(
    {
      disconnected: true,
      uninstalledOnGitHub: false,
      cacheEntriesRemoved,
      note: "Orbit connection marked DISCONNECTED and installation bindings revoked. Uninstall the App separately on GitHub to revoke GitHub-side installation access.",
    },
    ctx.requestId,
  );
}
