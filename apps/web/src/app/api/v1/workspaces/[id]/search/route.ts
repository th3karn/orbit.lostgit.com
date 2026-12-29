import { StudioSearchRequestSchema } from "@orbit/studio-contracts";
import { jsonError, parseJsonBody, requireAuthenticatedContext } from "@/server/api-context";

export async function POST(request: Request) {
  const auth = await requireAuthenticatedContext(request);
  if (!auth.ok) return auth.response;
  const body = await parseJsonBody(request, StudioSearchRequestSchema, auth.ctx.requestId);
  if (!body.ok) return body.response;
  return jsonError(
    "SERVICE_UNAVAILABLE",
    "Workspace global search requires an active isolated workspace agent.",
    auth.ctx.requestId,
  );
}
