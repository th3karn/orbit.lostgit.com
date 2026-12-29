import { jsonError, requireAuthenticatedContext } from "@/server/api-context";

export async function GET(request: Request) {
  const auth = await requireAuthenticatedContext(request);
  if (!auth.ok) return auth.response;
  return jsonError(
    "SERVICE_UNAVAILABLE",
    "Workspace runtime status requires migration 0008 and an active runtime worker.",
    auth.ctx.requestId,
  );
}
