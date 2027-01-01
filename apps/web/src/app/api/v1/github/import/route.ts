import { ImportRepositorySchema, normalizeRepoRelativePath } from "@orbit/github";
import { createOrbitAdminClient } from "@/lib/supabase/admin";
import { createOrbitServerClient } from "@/lib/supabase/server";
import { parseJsonBody, recordAuditEvent } from "@/server/api-context";
import {
  githubErrorResponse,
  githubJsonOk,
  requireGitHubConfiguredAndAuth,
} from "@/server/github/config";

/**
 * Metadata-only GitHub repository import into an authorized Orbit workspace.
 * Never executes repository code or downloads full archives.
 */
export async function POST(request: Request) {
  const gate = await requireGitHubConfiguredAndAuth(request);
  if (!gate.ok) return gate.response;
  const { ctx } = gate;

  const body = await parseJsonBody(request, ImportRepositorySchema, ctx.requestId);
  if (!body.ok) return body.response;

  const safeRoot = normalizeRepoRelativePath(body.data.projectRoot);
  if (safeRoot === null) {
    return githubErrorResponse("VALIDATION_ERROR", "Invalid projectRoot path.", ctx.requestId);
  }

  const supabase = await createOrbitServerClient();
  const admin = createOrbitAdminClient();
  if (!supabase || !admin) {
    return githubErrorResponse(
      "SERVICE_UNAVAILABLE",
      "Database persistence is unavailable; repository was not imported.",
      ctx.requestId,
    );
  }

  // Verify RLS-scoped repository visibility AND workspace ownership/membership.
  const [{ data: repoRow }, { data: wsRow }] = await Promise.all([
    supabase
      .from("github_repositories" as never)
      .select("id,github_repository_id,installation_id,full_name")
      .eq("id", body.data.repositoryId)
      .maybeSingle(),
    supabase
      .from("workspaces")
      .select("id,organization_id")
      .eq("id", body.data.workspaceId)
      .maybeSingle(),
  ]);

  if (!repoRow) {
    return githubErrorResponse(
      "REPOSITORY_ACCESS_DENIED",
      "Repository not found or not authorized for import.",
      ctx.requestId,
    );
  }
  if (!wsRow) {
    return githubErrorResponse(
      "REPOSITORY_ACCESS_DENIED",
      "Target workspace not found or not authorized.",
      ctx.requestId,
    );
  }

  const nowIso = new Date().toISOString();
  const { data: importRow, error: importErr } = await admin
    .from("github_repository_imports" as never)
    .upsert(
      {
        repository_id: body.data.repositoryId,
        workspace_id: body.data.workspaceId,
        organization_id: wsRow.organization_id,
        imported_by: ctx.user.id,
        idempotency_key: body.data.idempotencyKey,
        branch: body.data.branch,
        commit_sha: body.data.commitSha.toLowerCase(),
        project_root: safeRoot,
        sync_enabled: body.data.syncEnabled,
        status: "ACTIVE",
        updated_at: nowIso,
      } as never,
      { onConflict: "idempotency_key" },
    )
    .select("id,repository_id,workspace_id,branch,commit_sha,project_root,status,created_at")
    .single();

  if (importErr || !importRow) {
    return githubErrorResponse(
      "SERVICE_UNAVAILABLE",
      "Failed to persist repository import record.",
      ctx.requestId,
    );
  }

  await recordAuditEvent({
    actorUserId: ctx.user.id,
    organizationId: wsRow.organization_id,
    eventType: "GITHUB_REPOSITORY_IMPORTED",
    targetType: "github_repository_import",
    targetId: String((importRow as Record<string, unknown>)["id"]),
    requestId: ctx.requestId,
    metadata: {
      repositoryId: body.data.repositoryId,
      branch: body.data.branch,
      projectRoot: safeRoot,
    },
  });

  return githubJsonOk({ import: importRow }, ctx.requestId, 201);
}
