import { createOrbitServerClient } from "@/lib/supabase/server";
import {
  githubErrorResponse,
  githubJsonOk,
  requireGitHubConfiguredAndAuth,
} from "@/server/github/config";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Fetches a single authorized GitHub repository record scoped by RLS.
 */
export async function GET(request: Request, ctxParams: { params: Promise<{ id: string }> }) {
  const gate = await requireGitHubConfiguredAndAuth(request);
  if (!gate.ok) return gate.response;
  const { ctx } = gate;

  const { id } = await ctxParams.params;
  if (!UUID_REGEX.test(id)) {
    return githubErrorResponse("VALIDATION_ERROR", "Invalid repository id format.", ctx.requestId);
  }

  const supabase = await createOrbitServerClient();
  if (!supabase) {
    return githubErrorResponse(
      "SERVICE_UNAVAILABLE",
      "Database client is unavailable; cannot load repository.",
      ctx.requestId,
    );
  }

  const { data, error } = await supabase
    .from("github_repositories" as never)
    .select(
      "id,github_repository_id,installation_id,owner_login,owner_type,name,full_name,visibility,description,default_branch,primary_language,html_url,is_archived,is_fork,pushed_at,provider_updated_at,connection_status",
    )
    .eq("id", id)
    .maybeSingle();

  if (error) {
    return githubErrorResponse(
      "SERVICE_UNAVAILABLE",
      "Failed to query authorized GitHub repository.",
      ctx.requestId,
    );
  }
  if (!data) {
    return githubErrorResponse(
      "REPOSITORY_ACCESS_DENIED",
      "Repository not found or not authorized for the current user and installation.",
      ctx.requestId,
    );
  }

  const row = data as Record<string, unknown>;
  return githubJsonOk(
    {
      repository: {
        ...row,
        github_repository_id: String(row["github_repository_id"] ?? ""),
      },
    },
    ctx.requestId,
  );
}
