import { createOrbitServerClient } from "@/lib/supabase/server";
import {
  githubErrorResponse,
  githubJsonOk,
  requireGitHubConfiguredAndAuth,
} from "@/server/github/config";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Returns the latest persisted static dependency analysis for an authorized repository via RLS.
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
      "Database client is unavailable; cannot load repository analysis.",
      ctx.requestId,
    );
  }

  const { data: repo, error: repoErr } = await supabase
    .from("github_repositories" as never)
    .select("id")
    .eq("id", id)
    .maybeSingle();

  if (repoErr) {
    return githubErrorResponse(
      "SERVICE_UNAVAILABLE",
      "Failed to verify repository authorization.",
      ctx.requestId,
    );
  }
  if (!repo) {
    return githubErrorResponse(
      "REPOSITORY_ACCESS_DENIED",
      "Repository not authorized.",
      ctx.requestId,
    );
  }

  const { data, error } = await supabase
    .from("github_repository_analysis" as never)
    .select(
      "id,commit_sha,project_root,analysis_version,status,package_manager,runtime_readiness,is_monorepo,report,analyzed_at",
    )
    .eq("repository_id", id)
    .order("analyzed_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    return githubErrorResponse(
      "SERVICE_UNAVAILABLE",
      "Failed to query repository dependency analysis.",
      ctx.requestId,
    );
  }

  return githubJsonOk({ analysis: data ?? null }, ctx.requestId);
}
