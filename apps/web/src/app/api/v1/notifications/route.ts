import { z } from "zod";
import { toNotificationDTO } from "@orbit/database";
import {
  handleUnexpectedError,
  jsonError,
  jsonOk,
  parseJsonBody,
  requireAuthenticatedContext,
} from "@/server/api-context";

const MarkReadSchema = z.object({
  id: z.string().uuid(),
});

export async function GET(request: Request) {
  const auth = await requireAuthenticatedContext(request);
  if (!auth.ok) return auth.response;
  const { supabase, user, requestId } = auth.ctx;

  try {
    const { data, error } = await supabase
      .from("notifications")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(50);

    if (error) return jsonError("INTERNAL_ERROR", "Unable to load notifications.", requestId);
    return jsonOk({ notifications: (data ?? []).map(toNotificationDTO) }, requestId);
  } catch (err) {
    return handleUnexpectedError(err, requestId);
  }
}

export async function PATCH(request: Request) {
  const auth = await requireAuthenticatedContext(request);
  if (!auth.ok) return auth.response;
  const { supabase, user, requestId } = auth.ctx;

  const body = await parseJsonBody(request, MarkReadSchema, requestId);
  if (!body.ok) return body.response;

  try {
    const { data, error } = await supabase
      .from("notifications")
      .update({ read_at: new Date().toISOString() })
      .eq("id", body.data.id)
      .eq("user_id", user.id)
      .select("*")
      .maybeSingle();

    if (error) return jsonError("INTERNAL_ERROR", "Unable to update notification.", requestId);
    if (!data) return jsonError("NOT_FOUND", "Notification not found.", requestId);
    return jsonOk({ notification: toNotificationDTO(data) }, requestId);
  } catch (err) {
    return handleUnexpectedError(err, requestId);
  }
}
