import { AccountDeletionRequestSchema } from "@orbit/auth";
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
      .from("account_deletion_requests")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(10);

    if (error) return jsonError("INTERNAL_ERROR", "Unable to load deletion requests.", requestId);
    return jsonOk({ requests: data ?? [] }, requestId);
  } catch (err) {
    return handleUnexpectedError(err, requestId);
  }
}

export async function POST(request: Request) {
  const auth = await requireAuthenticatedContext(request);
  if (!auth.ok) return auth.response;
  const { supabase, user, requestId } = auth.ctx;

  const body = await parseJsonBody(request, AccountDeletionRequestSchema, requestId);
  if (!body.ok) return body.response;

  try {
    const scheduledFor = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString();
    const { data, error } = await supabase
      .from("account_deletion_requests")
      .insert({
        user_id: user.id,
        status: "REQUESTED",
        reason: body.data.reason ?? null,
        scheduled_for: scheduledFor,
      })
      .select("*")
      .single();

    if (error || !data) {
      return jsonError("INTERNAL_ERROR", "Unable to submit deletion request.", requestId);
    }

    await recordAuditEvent({
      actorUserId: user.id,
      eventType: "account.deletion_requested",
      targetType: "account_deletion_request",
      targetId: data.id,
      requestId,
    });

    return jsonOk(
      {
        deletionRequest: data,
        notice: "Your deletion request is recorded with a 14-day cancellation grace window.",
      },
      requestId,
      202,
    );
  } catch (err) {
    return handleUnexpectedError(err, requestId);
  }
}

export async function DELETE(request: Request) {
  const auth = await requireAuthenticatedContext(request);
  if (!auth.ok) return auth.response;
  const { supabase, user, requestId } = auth.ctx;

  const id = new URL(request.url).searchParams.get("id");
  if (!id) return jsonError("VALIDATION_ERROR", "Missing id query parameter.", requestId);

  try {
    const { data, error } = await supabase
      .from("account_deletion_requests")
      .update({ status: "CANCELLED" })
      .eq("id", id)
      .eq("user_id", user.id)
      .eq("status", "REQUESTED")
      .select("*")
      .maybeSingle();

    if (error) return jsonError("INTERNAL_ERROR", "Unable to cancel deletion request.", requestId);
    if (!data) return jsonError("NOT_FOUND", "Active deletion request not found.", requestId);

    await recordAuditEvent({
      actorUserId: user.id,
      eventType: "account.deletion_cancelled",
      targetType: "account_deletion_request",
      targetId: id,
      requestId,
    });

    return jsonOk({ deletionRequest: data }, requestId);
  } catch (err) {
    return handleUnexpectedError(err, requestId);
  }
}
