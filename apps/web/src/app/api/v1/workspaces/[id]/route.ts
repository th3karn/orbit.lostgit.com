import { jsonError, jsonOk, requireAuthenticatedContext } from "@/server/api-context";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAuthenticatedContext(request);
  if (!auth.ok) return auth.response;
  const { id } = await context.params;
  const { data, error } = await auth.ctx.supabase
    .from("workspaces")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (error) return jsonError("INTERNAL_ERROR", "Unable to load workspace.", auth.ctx.requestId);
  if (!data) return jsonError("NOT_FOUND", "Workspace not found.", auth.ctx.requestId);
  return jsonOk({ workspace: data, cloudExecutionEnabled: false }, auth.ctx.requestId);
}
