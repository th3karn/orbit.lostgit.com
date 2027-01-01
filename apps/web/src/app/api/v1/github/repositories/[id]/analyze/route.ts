import { createOrbitAdminClient } from "@/lib/supabase/admin";
import { createOrbitServerClient } from "@/lib/supabase/server";
import {
  githubErrorResponse,
  githubJsonOk,
  requireGitHubConfiguredAndAuth,
} from "@/server/github/config";
import { getValidGitHubUserAccessToken } from "@/server/github/credentials";
import { fetchAndAnalyzeRepoManifests } from "@/server/github/sync-service";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Performs bounded, read-only static dependency analysis for an authorized repository.
 * Zero code execution; persists results in github_repository_analysis + dependencies.
 */
export async function POST(request: Request, ctxParams: { params: Promise<{ id: string }> }) {
  const gate = await requireGitHubConfiguredAndAuth(request);
  if (!gate.ok) return gate.response;
  const { ctx, ghConfig } = gate;

  const { id } = await ctxParams.params;
  if (!UUID_REGEX.test(id)) {
    return githubErrorResponse("VALIDATION_ERROR", "Invalid repository id format.", ctx.requestId);
  }

  const supabase = await createOrbitServerClient();
  const admin = createOrbitAdminClient();
  if (!supabase || !admin || !ghConfig.clientId || !ghConfig.clientSecret) {
    return githubErrorResponse(
      "SERVICE_UNAVAILABLE",
      "Database persistence or GitHub credentials are unavailable.",
      ctx.requestId,
    );
  }

  const { data: repoRow } = await supabase
    .from("github_repositories" as never)
    .select("id,installation_id,full_name,default_branch")
    .eq("id", id)
    .maybeSingle();

  if (!repoRow) {
    return githubErrorResponse(
      "REPOSITORY_ACCESS_DENIED",
      "Repository not found or not authorized.",
      ctx.requestId,
    );
  }

  const repo = repoRow as Record<string, unknown>;
  const { data: conn } = await admin
    .from("github_connections" as never)
    .select("id")
    .eq("user_id", ctx.user.id)
    .eq("connection_status", "CONNECTED")
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!conn) {
    return githubErrorResponse(
      "REAUTHORIZATION_REQUIRED",
      "No active GitHub connection found; reconnect GitHub to analyze repositories.",
      ctx.requestId,
    );
  }

  const tokenResult = await getValidGitHubUserAccessToken({
    admin,
    userId: ctx.user.id,
    connectionId: String((conn as Record<string, unknown>)["id"]),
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

  const fullName = String(repo["full_name"]);
  const ref = String(repo["default_branch"] || "main");
  const result = await fetchAndAnalyzeRepoManifests({
    fullName,
    ref,
    projectRoot: ".",
    accessToken: tokenResult.accessToken,
    apiVersion: ghConfig.apiVersion,
  });

  if (!result.ok || !result.report) {
    return githubErrorResponse(
      "REPOSITORY_UNAVAILABLE",
      result.error ?? "Unable to analyze repository manifests.",
      ctx.requestId,
    );
  }

  return githubJsonOk(
    {
      repositoryId: id,
      fullName,
      ref,
      manifestsFound: result.manifestsFound,
      analysis: result.report,
    },
    ctx.requestId,
  );
}
