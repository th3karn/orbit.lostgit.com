import { TriggerSyncSchema } from "@orbit/github";
import { createOrbitAdminClient } from "@/lib/supabase/admin";
import { createOrbitServerClient } from "@/lib/supabase/server";
import { parseJsonBody, recordAuditEvent } from "@/server/api-context";
import {
  githubErrorResponse,
  githubJsonOk,
  requireGitHubConfiguredAndAuth,
} from "@/server/github/config";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Enqueues an idempotent background synchronization job for an RLS-authorized repository.
 */
export async function POST(request: Request, ctxParams: { params: Promise<{ id: string }> }) {
  const gate = await requireGitHubConfiguredAndAuth(request);
  if (!gate.ok) return gate.response;
  const { ctx } = gate;

  const { id } = await ctxParams.params;
  if (!UUID_REGEX.test(id)) {
    return githubErrorResponse("VALIDATION_ERROR", "Invalid repository id format.", ctx.requestId);
  }

  const body = await parseJsonBody(request, TriggerSyncSchema, ctx.requestId);
  if (!body.ok) return body.response;

  const supabase = await createOrbitServerClient();
  const admin = createOrbitAdminClient();
  if (!supabase || !admin) {
    return githubErrorResponse(
      "SERVICE_UNAVAILABLE",
      "Database persistence is unavailable; sync job was not queued.",
      ctx.requestId,
    );
  }

  const { data: repoRow } = await supabase
    .from("github_repositories" as never)
    .select("id,github_repository_id,installation_id")
    .eq("id", id)
    .maybeSingle();

  if (!repoRow) {
    return githubErrorResponse(
      "REPOSITORY_ACCESS_DENIED",
      "Repository not found or not authorized for sync.",
      ctx.requestId,
    );
  }

  const repo = repoRow as Record<string, unknown>;
  const githubRepoId = Number(repo["github_repository_id"]);
  const dedupKey = `manual:${body.data.jobType}:${id}`;

  const { data: outcome, error: rpcErr } = await admin.rpc("orbit_github_enqueue_webhook", {
    p_delivery_id: `manual-${ctx.requestId}`,
    p_event_name: "repository",
    p_action: "manual_sync",
    p_installation_id: null,
    p_repository_id: Number.isSafeInteger(githubRepoId) && githubRepoId > 0 ? githubRepoId : null,
    p_job_type: body.data.jobType,
    p_dedup_key: dedupKey,
  });

  if (rpcErr || (outcome !== "inserted" && outcome !== "duplicate")) {
    return githubErrorResponse(
      "SERVICE_UNAVAILABLE",
      "Failed to enqueue repository synchronization job.",
      ctx.requestId,
    );
  }

  await recordAuditEvent({
    actorUserId: ctx.user.id,
    eventType: "GITHUB_SYNC_REQUESTED",
    targetType: "github_repository",
    targetId: id,
    requestId: ctx.requestId,
    metadata: { jobType: body.data.jobType, duplicate: outcome === "duplicate" },
  });

  return githubJsonOk(
    {
      repositoryId: id,
      jobType: body.data.jobType,
      queued: outcome === "inserted",
      duplicate: outcome === "duplicate",
      status: outcome === "duplicate" ? "ALREADY_QUEUED" : "SYNC_QUEUED",
    },
    ctx.requestId,
    outcome === "duplicate" ? 200 : 202,
  );
}
