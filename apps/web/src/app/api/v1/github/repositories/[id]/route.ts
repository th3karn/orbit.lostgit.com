import { githubErrorResponse, requireGitHubConfiguredAndAuth } from "@/server/github/config";

export async function GET(request: Request) {
  const gate = await requireGitHubConfiguredAndAuth(request);
  if (!gate.ok) return gate.response;
  return githubErrorResponse(
    "REPOSITORY_ACCESS_DENIED",
    "Repository not found or not authorized for the current user and installation.",
    gate.ctx.requestId,
  );
}
