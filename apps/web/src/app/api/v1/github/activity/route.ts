import { createOrbitServerClient } from "@/lib/supabase/server";
import {
  githubErrorResponse,
  githubJsonOk,
  requireGitHubConfiguredAndAuth,
} from "@/server/github/config";

/**
 * Lists GitHub integration events visible to the authenticated user or org admins via RLS.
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
      "Database client is unavailable; cannot load GitHub integration activity.",
      ctx.requestId,
    );
  }

  const { data, error } = await supabase
    .from("github_integration_events" as never)
    .select("id,organization_id,installation_id,repository_id,event_type,summary,created_at")
    .order("created_at", { ascending: false })
    .limit(50);

  if (error) {
    return githubErrorResponse(
      "SERVICE_UNAVAILABLE",
      "Failed to query authorized GitHub integration events.",
      ctx.requestId,
    );
  }

  const events = Array.isArray(data) ? data : [];
  return githubJsonOk({ events, count: events.length }, ctx.requestId);
}
