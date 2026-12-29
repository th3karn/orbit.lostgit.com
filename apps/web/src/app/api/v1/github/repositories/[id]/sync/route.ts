import { TriggerSyncSchema } from "@orbit/github";
import { parseJsonBody } from "@/server/api-context";
import { githubErrorResponse, requireGitHubConfiguredAndAuth } from "@/server/github/config";

export async function POST(request: Request) {
  const gate = await requireGitHubConfiguredAndAuth(request);
  if (!gate.ok) return gate.response;
  const body = await parseJsonBody(request, TriggerSyncSchema, gate.ctx.requestId);
  if (!body.ok) return body.response;
  return githubErrorResponse(
    "REPOSITORY_ACCESS_DENIED",
    "Repository not authorized.",
    gate.ctx.requestId,
  );
}
