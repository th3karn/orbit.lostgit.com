import { z } from "zod";
import { createOrbitAdminClient } from "@/lib/supabase/admin";
import { createOrbitServerClient } from "@/lib/supabase/server";
import { parseJsonBody, recordAuditEvent } from "@/server/api-context";
import {
  githubErrorResponse,
  githubJsonOk,
  requireGitHubConfiguredAndAuth,
} from "@/server/github/config";
import { getValidGitHubUserAccessToken } from "@/server/github/credentials";
import {
  enqueueInstallationSyncJob,
  syncInstallationRepositoriesForUser,
} from "@/server/github/sync-service";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const InstallationSyncBodySchema = z
  .object({
    startPage: z.number().int().min(1).max(200).optional(),
    maxPages: z.number().int().min(1).max(10).optional(),
  })
  .default({});

/**
 * Authorized manual repository discovery / retry endpoint for a verified GitHub App installation.
 * Uses the exact same syncInstallationRepositoriesForUser service as /github/setup so initial
 * discovery and manual retries produce consistent counts, statuses, and authorization grants.
 */
export async function POST(request: Request, ctxParams: { params: Promise<{ id: string }> }) {
  const gate = await requireGitHubConfiguredAndAuth(request);
  if (!gate.ok) return gate.response;
  const { ctx, ghConfig } = gate;

  const { id } = await ctxParams.params;
  if (!UUID_REGEX.test(id)) {
    return githubErrorResponse(
      "VALIDATION_ERROR",
      "Invalid installation id format.",
      ctx.requestId,
    );
  }

  let startPage = 1;
  let maxPages = 5;
  const contentLength = Number(request.headers.get("content-length"));
  if (contentLength > 0 || request.headers.get("content-type")?.includes("application/json")) {
    const body = await parseJsonBody(request, InstallationSyncBodySchema, ctx.requestId);
    if (!body.ok) return body.response;
    startPage = body.data.startPage ?? 1;
    maxPages = body.data.maxPages ?? 5;
  }

  const supabase = await createOrbitServerClient();
  const admin = createOrbitAdminClient();
  if (!supabase || !admin || !ghConfig.clientId || !ghConfig.clientSecret) {
    return githubErrorResponse(
      "SERVICE_UNAVAILABLE",
      "Database persistence or GitHub App credentials are unavailable.",
      ctx.requestId,
    );
  }

  // Verify caller has RLS visibility to this installation.
  const { data: instRow, error: instErr } = await supabase
    .from("github_installations" as never)
    .select("id,github_installation_id,status")
    .eq("id", id)
    .maybeSingle();

  if (instErr) {
    return githubErrorResponse(
      "SERVICE_UNAVAILABLE",
      "Failed to verify authorized GitHub installation.",
      ctx.requestId,
    );
  }
  if (!instRow) {
    return githubErrorResponse(
      "INSTALLATION_REQUIRED",
      "Installation not found or not authorized for synchronization.",
      ctx.requestId,
    );
  }

  const inst = instRow as Record<string, unknown>;
  const instStatus = String(inst["status"] ?? "");
  if (instStatus === "SUSPENDED") {
    return githubErrorResponse(
      "INSTALLATION_SUSPENDED",
      "GitHub App installation is suspended on GitHub. Unsuspend it before syncing.",
      ctx.requestId,
    );
  }
  if (instStatus === "DELETED") {
    return githubErrorResponse(
      "INSTALLATION_REVOKED",
      "GitHub App installation has been removed on GitHub.",
      ctx.requestId,
    );
  }

  const githubInstallationId = Number(inst["github_installation_id"]);
  if (!Number.isSafeInteger(githubInstallationId) || githubInstallationId <= 0) {
    return githubErrorResponse(
      "VALIDATION_ERROR",
      "Stored GitHub installation identifier is invalid.",
      ctx.requestId,
    );
  }

  const { data: connRow, error: connErr } = await admin
    .from("github_connections" as never)
    .select("id,connection_status")
    .eq("user_id", ctx.user.id)
    .eq("connection_status", "CONNECTED")
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (connErr) {
    return githubErrorResponse(
      "SERVICE_UNAVAILABLE",
      "Failed to verify active GitHub connection.",
      ctx.requestId,
    );
  }
  if (!connRow) {
    return githubErrorResponse(
      "REAUTHORIZATION_REQUIRED",
      "No active GitHub connection found. Reconnect your GitHub account to retry synchronization.",
      ctx.requestId,
    );
  }

  const tokenResult = await getValidGitHubUserAccessToken({
    admin,
    userId: ctx.user.id,
    connectionId: String((connRow as Record<string, unknown>)["id"]),
    clientId: ghConfig.clientId,
    clientSecret: ghConfig.clientSecret,
  });

  if (!tokenResult.ok) {
    return githubErrorResponse(
      tokenResult.code === "REAUTHORIZATION_REQUIRED"
        ? "REAUTHORIZATION_REQUIRED"
        : "SERVICE_UNAVAILABLE",
      tokenResult.message,
      ctx.requestId,
    );
  }

  const syncResult = await syncInstallationRepositoriesForUser({
    admin,
    userId: ctx.user.id,
    installationRowId: id,
    githubInstallationId,
    userAccessToken: tokenResult.accessToken,
    apiVersion: ghConfig.apiVersion,
    startPage,
    maxPages,
    requestId: ctx.requestId,
  });

  let continuationQueued = false;
  if (syncResult.hasMore && syncResult.nextPage !== null) {
    const enq = await enqueueInstallationSyncJob({
      admin,
      installationRowId: id,
      githubInstallationId,
      startPage: syncResult.nextPage,
      action: "continuation",
      requestId: ctx.requestId,
    });
    continuationQueued = enq.ok && (enq.queued || enq.duplicate);
  }

  await recordAuditEvent({
    actorUserId: ctx.user.id,
    eventType: "GITHUB_INSTALLATION_SYNC_REQUESTED",
    targetType: "github_installation",
    targetId: id,
    requestId: ctx.requestId,
    metadata: {
      syncStatus: syncResult.status,
      discoveredCount: syncResult.discoveredCount,
      persistedCount: syncResult.persistedCount,
      authorizedCount: syncResult.authorizedCount,
      failedCount: syncResult.failedCount,
      incomplete: syncResult.incomplete,
      hasMore: syncResult.hasMore,
      continuationQueued,
      failureCategories: syncResult.failureCategories.join(",") || null,
    },
  });

  const payload = {
    installationId: id,
    ...syncResult,
    continuationQueued,
  };

  if (syncResult.status === "SYNC_COMPLETED") {
    return githubJsonOk(payload, ctx.requestId, 200);
  }
  if (syncResult.status === "SYNC_PARTIAL") {
    return githubJsonOk(payload, ctx.requestId, 206);
  }
  if (syncResult.status === "REAUTHORIZATION_REQUIRED") {
    return githubErrorResponse(
      "REAUTHORIZATION_REQUIRED",
      syncResult.error ?? "GitHub authorization expired; reconnect your account.",
      ctx.requestId,
      payload,
    );
  }
  if (syncResult.status === "RATE_LIMITED") {
    return githubErrorResponse(
      "RATE_LIMITED",
      syncResult.error ?? "GitHub API rate limit reached; retry after cooldown.",
      ctx.requestId,
      payload,
    );
  }
  if (syncResult.status === "ACCESS_REVOKED") {
    return githubErrorResponse(
      "REPOSITORY_ACCESS_DENIED",
      syncResult.error ?? "GitHub access to this installation was denied or revoked.",
      ctx.requestId,
      payload,
    );
  }
  return githubErrorResponse(
    "SYNC_FAILED",
    syncResult.error ?? "Repository synchronization failed.",
    ctx.requestId,
    payload,
  );
}
