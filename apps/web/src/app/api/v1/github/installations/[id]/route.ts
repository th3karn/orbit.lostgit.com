import { createOrbitServerClient } from "@/lib/supabase/server";
import {
  githubErrorResponse,
  githubJsonOk,
  requireGitHubConfiguredAndAuth,
} from "@/server/github/config";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Fetches a single GitHub App installation record scoped by RLS to the caller's user/org bindings.
 */
export async function GET(request: Request, ctxParams: { params: Promise<{ id: string }> }) {
  const gate = await requireGitHubConfiguredAndAuth(request);
  if (!gate.ok) return gate.response;
  const { ctx } = gate;

  const { id } = await ctxParams.params;
  if (!UUID_REGEX.test(id)) {
    return githubErrorResponse(
      "VALIDATION_ERROR",
      "Invalid installation id format.",
      ctx.requestId,
    );
  }

  const supabase = await createOrbitServerClient();
  if (!supabase) {
    return githubErrorResponse(
      "SERVICE_UNAVAILABLE",
      "Database client is unavailable; cannot inspect installation.",
      ctx.requestId,
    );
  }

  const { data, error } = await supabase
    .from("github_installations" as never)
    .select(
      "id,github_installation_id,account_github_id,account_login,account_type,repository_selection,status,suspended_at,last_synced_at,updated_at",
    )
    .eq("id", id)
    .maybeSingle();

  if (error) {
    return githubErrorResponse(
      "SERVICE_UNAVAILABLE",
      "Failed to query authorized GitHub installation.",
      ctx.requestId,
    );
  }
  if (!data) {
    return githubErrorResponse(
      "INSTALLATION_REQUIRED",
      "Installation not found or not bound to the current Orbit tenant.",
      ctx.requestId,
    );
  }

  const row = data as Record<string, unknown>;
  return githubJsonOk(
    {
      installation: {
        ...row,
        github_installation_id: String(row["github_installation_id"] ?? ""),
        account_github_id: String(row["account_github_id"] ?? ""),
      },
    },
    ctx.requestId,
  );
}
