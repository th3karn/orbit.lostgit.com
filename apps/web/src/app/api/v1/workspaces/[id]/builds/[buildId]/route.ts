import { jsonError, requireAuthenticatedContext } from "@/server/api-context";

export async function GET(request: Request) {
  const auth = await requireAuthenticatedContext(request);
  if (!auth.ok) return auth.response;
  return jsonError(
    "NOT_FOUND",
    "Build not found or remote build backend not provisioned.",
    auth.ctx.requestId,
  );
}
