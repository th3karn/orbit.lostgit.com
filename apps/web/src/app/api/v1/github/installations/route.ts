import { githubJsonOk, requireGitHubConfiguredAndAuth } from "@/server/github/config";

export async function GET(request: Request) {
  const gate = await requireGitHubConfiguredAndAuth(request);
  if (!gate.ok) return gate.response;
  return githubJsonOk({ installations: [], requiresLiveDatabase: true }, gate.ctx.requestId);
}
