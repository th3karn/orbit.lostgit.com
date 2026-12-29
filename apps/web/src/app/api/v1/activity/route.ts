import {
  handleUnexpectedError,
  jsonError,
  jsonOk,
  requireAuthenticatedContext,
} from "@/server/api-context";

export async function GET(request: Request) {
  const auth = await requireAuthenticatedContext(request);
  if (!auth.ok) return auth.response;
  const { supabase, requestId } = auth.ctx;

  try {
    const { data, error } = await supabase
      .from("audit_logs")
      .select(
        "id, actor_user_id, organization_id, event_type, target_type, target_id, request_id, metadata, created_at",
      )
      .order("created_at", { ascending: false })
      .limit(100);

    if (error) return jsonError("INTERNAL_ERROR", "Unable to load activity log.", requestId);
    return jsonOk({ events: data ?? [] }, requestId);
  } catch (err) {
    return handleUnexpectedError(err, requestId);
  }
}
