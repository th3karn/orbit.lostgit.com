import { jsonError, requireAuthenticatedContext } from "@/server/api-context";

export async function POST(request: Request) {
  const auth = await requireAuthenticatedContext(request);
  if (!auth.ok) return auth.response;
  return jsonError(
    "SERVICE_UNAVAILABLE",
    "Workspace resume requires an active trusted runtime worker.",
    auth.ctx.requestId,
  );
}
