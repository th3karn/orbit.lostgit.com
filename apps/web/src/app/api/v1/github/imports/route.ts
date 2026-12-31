import { createOrbitServerClient } from "@/lib/supabase/server";
import {
  githubErrorResponse,
  githubJsonOk,
  requireGitHubConfiguredAndAuth,
} from "@/server/github/config";

/**
 * Lists imported GitHub repositories visible to the authenticated user or org members via RLS.
 * Returns 503 if database access fails — never returns fake empty success on error.
 */
export async function GET(request: Request) {
  const gate = await requireGitHubConfiguredAndAuth(request);
  if (!gate.ok) return gate.response;
  const { ctx } = gate;

  const supabase = await createOrbitServerClient();
  if (!supabase) {
    return githubErrorResponse(
      "SERVICE_UNAVAILABLE",
      "Database client is unavailable; cannot load GitHub repository imports.",
      ctx.requestId,
    );
  }

  const { data, error } = await supabase
    .from("github_repository_imports" as never)
    .select(
      "id,repository_id,cloud_project_id,workspace_id,organization_id,branch,commit_sha,project_root,sync_enabled,status,last_synced_at,created_at,updated_at",
    )
    .order("updated_at", { ascending: false })
    .limit(50);

  if (error) {
    return githubErrorResponse(
      "SERVICE_UNAVAILABLE",
      "Failed to query authorized GitHub repository imports.",
      ctx.requestId,
    );
  }

  const imports = Array.isArray(data) ? data : [];
  return githubJsonOk({ imports, count: imports.length }, ctx.requestId);
}
