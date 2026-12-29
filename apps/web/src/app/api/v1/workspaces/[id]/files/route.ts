import { jsonError, requireAuthenticatedContext } from "@/server/api-context";

export async function GET(request: Request) {
  const auth = await requireAuthenticatedContext(request);
  if (!auth.ok) return auth.response;
  return jsonError(
    "SERVICE_UNAVAILABLE",
    "Workspace file access requires an active isolated workspace agent (Phase 10 runtime is unavailable on this host).",
    auth.ctx.requestId,
  );
}

export async function POST(request: Request) {
  const auth = await requireAuthenticatedContext(request);
  if (!auth.ok) return auth.response;
  return jsonError(
    "SERVICE_UNAVAILABLE",
    "Workspace file creation requires an active isolated workspace agent.",
    auth.ctx.requestId,
  );
}

export async function PATCH(request: Request) {
  const auth = await requireAuthenticatedContext(request);
  if (!auth.ok) return auth.response;
  return jsonError(
    "SERVICE_UNAVAILABLE",
    "Workspace file saves require revision validation through an active workspace agent.",
    auth.ctx.requestId,
  );
}
