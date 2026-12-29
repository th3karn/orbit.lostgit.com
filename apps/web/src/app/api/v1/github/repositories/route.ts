import { GitHubRepositoryFilterSchema } from "@orbit/github";
import {
  githubErrorResponse,
  githubJsonOk,
  requireGitHubConfiguredAndAuth,
} from "@/server/github/config";

export async function GET(request: Request) {
  const gate = await requireGitHubConfiguredAndAuth(request);
  if (!gate.ok) return gate.response;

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
      gate.ctx.requestId,
    );
  }

  return githubJsonOk(
    {
      repositories: [],
      page: parsed.data.page,
      perPage: parsed.data.perPage,
      total: 0,
      note: "No live GitHub App installations are linked in this environment.",
    },
    gate.ctx.requestId,
  );
}
