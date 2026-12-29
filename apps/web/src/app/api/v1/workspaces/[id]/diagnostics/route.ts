import { jsonOk, requireAuthenticatedContext } from "@/server/api-context";

export async function GET(request: Request) {
  const auth = await requireAuthenticatedContext(request);
  if (!auth.ok) return auth.response;
  return jsonOk(
    {
      diagnostics: [],
      status: "LANGUAGE_SERVICE_UNAVAILABLE",
      note: "Workspace-aware language diagnostics require an active runtime agent. No fabricated diagnostics are returned.",
    },
    auth.ctx.requestId,
  );
}
