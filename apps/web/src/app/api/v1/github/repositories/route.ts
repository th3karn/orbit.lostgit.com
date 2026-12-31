import { GitHubRepositoryFilterSchema } from "@orbit/github";
import { createOrbitServerClient } from "@/lib/supabase/server";
import {
  githubErrorResponse,
  githubJsonOk,
  requireGitHubConfiguredAndAuth,
} from "@/server/github/config";

/**
 * Lists authorized GitHub repositories visible to the authenticated user via RLS.
 * Returns 503 if database access fails — never fabricates empty success on error.
 */
export async function GET(request: Request) {
  const gate = await requireGitHubConfiguredAndAuth(request);
  if (!gate.ok) return gate.response;
  const { ctx } = gate;

  const url = new URL(request.url);
  const parsed = GitHubRepositoryFilterSchema.safeParse({
    search: url.searchParams.get("search") ?? undefined,
    installationId: url.searchParams.get("installationId") ?? undefined,
    organizationId: url.searchParams.get("organizationId") ?? undefined,
    visibility: url.searchParams.get("visibility") ?? "all",
    language: url.searchParams.get("language") ?? undefined,
    archived: url.searchParams.get("archived") ?? "all",
    imported: url.searchParams.get("imported") ?? "all",
    sort: url.searchParams.get("sort") ?? "updated",
    page: url.searchParams.get("page") ?? 1,
    perPage: url.searchParams.get("perPage") ?? 30,
  });

  if (!parsed.success) {
    return githubErrorResponse(
      "VALIDATION_ERROR",
      "Invalid repository filter parameters.",
      ctx.requestId,
    );
  }

  const supabase = await createOrbitServerClient();
  if (!supabase) {
    return githubErrorResponse(
      "SERVICE_UNAVAILABLE",
      "Database client is unavailable; cannot query authorized repositories.",
      ctx.requestId,
    );
  }

  const filter = parsed.data;
  const from = (filter.page - 1) * filter.perPage;
  const to = from + filter.perPage - 1;

  let query = supabase
    .from("github_repositories" as never)
    .select(
      "id,github_repository_id,installation_id,owner_login,owner_type,name,full_name,visibility,description,default_branch,primary_language,html_url,is_archived,is_fork,pushed_at,provider_updated_at,connection_status",
      { count: "exact" },
    );

  if (filter.installationId) {
    query = query.eq("installation_id", filter.installationId);
  }
  if (filter.visibility !== "all") {
    query = query.eq("visibility", filter.visibility);
  }
  if (filter.archived === "active") {
    query = query.eq("is_archived", false);
  } else if (filter.archived === "archived") {
    query = query.eq("is_archived", true);
  }
  if (filter.language) {
    query = query.eq("primary_language", filter.language);
  }
  if (filter.search) {
    const safeTerm = filter.search.replace(/[%_,()]/g, "").trim();
    if (safeTerm) {
      query = query.ilike("full_name", `%${safeTerm}%`);
    }
  }

  const sortCol =
    filter.sort === "name"
      ? "full_name"
      : filter.sort === "pushed"
        ? "pushed_at"
        : "provider_updated_at";
  const { data, error, count } = await query
    .order(sortCol, { ascending: filter.sort === "name" })
    .range(from, to);

  if (error) {
    return githubErrorResponse(
      "SERVICE_UNAVAILABLE",
      "Failed to query authorized GitHub repositories.",
      ctx.requestId,
    );
  }

  const rows = Array.isArray(data) ? data : [];
  return githubJsonOk(
    {
      repositories: rows.map((row) => {
        const r = row as Record<string, unknown>;
        return {
          ...r,
          github_repository_id: String(r["github_repository_id"] ?? ""),
        };
      }),
      page: filter.page,
      perPage: filter.perPage,
      total: count ?? rows.length,
    },
    ctx.requestId,
  );
}
