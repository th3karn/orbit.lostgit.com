import { githubErrorResponse, requireGitHubConfiguredAndAuth } from "@/server/github/config";

export async function GET(request: Request) {
  const gate = await requireGitHubConfiguredAndAuth(request);
  if (!gate.ok) return gate.response;
  return githubErrorResponse(
    "REPOSITORY_ACCESS_DENIED",
    "Repository not authorized.",
    gate.ctx.requestId,
  );
}
