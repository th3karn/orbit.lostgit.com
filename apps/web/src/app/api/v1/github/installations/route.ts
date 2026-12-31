import { createOrbitServerClient } from "@/lib/supabase/server";
import {
  githubErrorResponse,
  githubJsonOk,
  requireGitHubConfiguredAndAuth,
} from "@/server/github/config";

/**
 * Lists GitHub App installations actually bound to the authenticated user or their orgs via RLS.
 * Returns 503 if the database query fails — never returns fake empty success on error.
 */
export async function GET(request: Request) {
  const gate = await requireGitHubConfiguredAndAuth(request);
  if (!gate.ok) return gate.response;
  const { ctx } = gate;

  const supabase = await createOrbitServerClient();
  if (!supabase) {
    return githubErrorResponse(
      "SERVICE_UNAVAILABLE",
      "Database client is unavailable; cannot list verified GitHub installations.",
      ctx.requestId,
    );
  }

  const { data, error } = await supabase
    .from("github_installations" as never)
    .select(
      "id,github_installation_id,account_github_id,account_login,account_type,repository_selection,status,suspended_at,last_synced_at,updated_at",
    )
    .order("updated_at", { ascending: false });

  if (error) {
    return githubErrorResponse(
      "SERVICE_UNAVAILABLE",
      "Failed to query authorized GitHub installations.",
      ctx.requestId,
    );
  }

  const rows = Array.isArray(data) ? data : [];
  return githubJsonOk(
    {
      installations: rows.map((row) => {
        const r = row as Record<string, unknown>;
        return {
          ...r,
          // Serialize BIGINT identifiers as decimal strings to avoid JS Number precision loss.
          github_installation_id: String(r["github_installation_id"] ?? ""),
          account_github_id: String(r["account_github_id"] ?? ""),
        };
      }),
      count: rows.length,
    },
    ctx.requestId,
  );
}
