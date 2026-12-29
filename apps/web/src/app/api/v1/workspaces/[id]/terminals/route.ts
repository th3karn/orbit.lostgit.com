import { jsonError, jsonOk, requireAuthenticatedContext } from "@/server/api-context";

export async function GET(request: Request) {
  const auth = await requireAuthenticatedContext(request);
  if (!auth.ok) return auth.response;
  return jsonOk({ terminals: [], status: "TERMINAL_UNAVAILABLE" }, auth.ctx.requestId);
}

export async function POST(request: Request) {
  const auth = await requireAuthenticatedContext(request);
  if (!auth.ok) return auth.response;
  return jsonError(
    "SERVICE_UNAVAILABLE",
    "TERMINAL_UNAVAILABLE: Interactive PTY sessions require an isolated workspace runtime and authenticated realtime gateway. Host shells are never spawned.",
    auth.ctx.requestId,
  );
}
