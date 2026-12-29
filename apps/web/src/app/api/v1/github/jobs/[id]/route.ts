import { githubErrorResponse, requireGitHubConfiguredAndAuth } from "@/server/github/config";

export async function GET(request: Request) {
  const gate = await requireGitHubConfiguredAndAuth(request);
  if (!gate.ok) return gate.response;
  return githubErrorResponse("REPOSITORY_UNAVAILABLE", "Sync job not found.", gate.ctx.requestId);
}
