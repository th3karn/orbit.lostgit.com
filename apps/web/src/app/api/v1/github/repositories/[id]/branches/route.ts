import { createOrbitServerClient } from "@/lib/supabase/server";
import {
  githubErrorResponse,
  githubJsonOk,
  requireGitHubConfiguredAndAuth,
} from "@/server/github/config";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Lists synced branches for an authorized repository scoped by RLS.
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
      "Database client is unavailable; cannot load branches.",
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
    .from("github_repository_branches" as never)
    .select("id,name,commit_sha,is_default,is_protected,last_commit_at,synced_at")
    .eq("repository_id", id)
    .order("is_default", { ascending: false })
    .order("name", { ascending: true });

  if (error) {
    return githubErrorResponse(
      "SERVICE_UNAVAILABLE",
      "Failed to query repository branches.",
      ctx.requestId,
    );
  }

  const branches = Array.isArray(data) ? data : [];
  return githubJsonOk({ branches, count: branches.length }, ctx.requestId);
}
