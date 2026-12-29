import { githubErrorResponse, requireGitHubConfiguredAndAuth } from "@/server/github/config";

export async function GET(request: Request, _ctx: { params: Promise<{ id: string }> }) {
  const gate = await requireGitHubConfiguredAndAuth(request);
  if (!gate.ok) return gate.response;
  return githubErrorResponse(
    "INSTALLATION_REQUIRED",
    "Installation not found or not bound to the current Orbit tenant.",
    gate.ctx.requestId,
  );
}
