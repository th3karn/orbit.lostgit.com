import { ImportRepositorySchema, normalizeRepoRelativePath } from "@orbit/github";
import { parseJsonBody } from "@/server/api-context";
import { githubErrorResponse, requireGitHubConfiguredAndAuth } from "@/server/github/config";

export async function POST(request: Request) {
  const gate = await requireGitHubConfiguredAndAuth(request);
  if (!gate.ok) return gate.response;
  const body = await parseJsonBody(request, ImportRepositorySchema, gate.ctx.requestId);
  if (!body.ok) return body.response;
  if (normalizeRepoRelativePath(body.data.projectRoot) === null) {
    return githubErrorResponse("VALIDATION_ERROR", "Invalid projectRoot path.", gate.ctx.requestId);
  }
  return githubErrorResponse(
    "REPOSITORY_ACCESS_DENIED",
    "Repository not authorized for import.",
    gate.ctx.requestId,
  );
}
