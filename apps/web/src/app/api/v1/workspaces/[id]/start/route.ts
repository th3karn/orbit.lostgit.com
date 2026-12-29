import { jsonError, requireAuthenticatedContext } from "@/server/api-context";

async function handleLifecycleAction(request: Request, action: string) {
  const auth = await requireAuthenticatedContext(request);
  if (!auth.ok) return auth.response;
  return jsonError(
    "SERVICE_UNAVAILABLE",
    `Workspace lifecycle action "${action}" requires an active trusted runtime worker (Phase 10 container execution is not provisioned in this environment).`,
    auth.ctx.requestId,
  );
}

export async function POST(request: Request) {
  return handleLifecycleAction(request, "start");
}
