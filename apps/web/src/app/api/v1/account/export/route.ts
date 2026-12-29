import { AccountExportRequestSchema } from "@orbit/auth";
import {
  handleUnexpectedError,
  jsonError,
  jsonOk,
  parseJsonBody,
  recordAuditEvent,
  requireAuthenticatedContext,
} from "@/server/api-context";

export async function GET(request: Request) {
  const auth = await requireAuthenticatedContext(request);
  if (!auth.ok) return auth.response;
  const { supabase, user, requestId } = auth.ctx;

  try {
    const { data, error } = await supabase
      .from("account_export_requests")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(20);

    if (error) return jsonError("INTERNAL_ERROR", "Unable to load export requests.", requestId);
    return jsonOk({ exports: data ?? [] }, requestId);
  } catch (err) {
    return handleUnexpectedError(err, requestId);
  }
}

export async function POST(request: Request) {
  const auth = await requireAuthenticatedContext(request);
  if (!auth.ok) return auth.response;
  const { supabase, user, requestId } = auth.ctx;

  const body = await parseJsonBody(request, AccountExportRequestSchema, requestId);
  if (!body.ok) return body.response;

  try {
    const { data, error } = await supabase
      .from("account_export_requests")
      .insert({
        user_id: user.id,
        format: body.data.format,
        include_activity_logs: body.data.includeActivityLogs,
        status: "PENDING",
      })
      .select("*")
      .single();

    if (error || !data) {
      return jsonError("INTERNAL_ERROR", "Unable to queue account export request.", requestId);
    }

    await recordAuditEvent({
      actorUserId: user.id,
      eventType: "account.export_requested",
      targetType: "account_export_request",
      targetId: data.id,
      requestId,
    });

    return jsonOk(
      {
        exportRequest: data,
        processingNote:
          "Export job record created. Background archive generation into the private account-exports bucket runs via the future cloud worker.",
      },
      requestId,
      202,
    );
  } catch (err) {
    return handleUnexpectedError(err, requestId);
  }
}
