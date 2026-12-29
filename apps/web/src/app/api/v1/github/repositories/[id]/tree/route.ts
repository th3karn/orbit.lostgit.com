import { normalizeRepoRelativePath } from "@orbit/github";
import { githubErrorResponse, requireGitHubConfiguredAndAuth } from "@/server/github/config";

export async function GET(request: Request) {
  const gate = await requireGitHubConfiguredAndAuth(request);
  if (!gate.ok) return gate.response;
  const rawPath = new URL(request.url).searchParams.get("path");
  if (normalizeRepoRelativePath(rawPath) === null) {
    return githubErrorResponse(
      "VALIDATION_ERROR",
      "Invalid repository-relative path.",
      gate.ctx.requestId,
    );
  }
  return githubErrorResponse(
    "REPOSITORY_ACCESS_DENIED",
    "Repository not authorized.",
    gate.ctx.requestId,
  );
}
