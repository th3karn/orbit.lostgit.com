import { RegisterDeviceSchema } from "@orbit/auth";
import { toDeviceDTO } from "@orbit/database";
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
      .from("devices")
      .select("*")
      .eq("user_id", user.id)
      .order("last_seen_at", { ascending: false });

    if (error) return jsonError("INTERNAL_ERROR", "Unable to list devices.", requestId);
    return jsonOk({ devices: (data ?? []).map(toDeviceDTO) }, requestId);
  } catch (err) {
    return handleUnexpectedError(err, requestId);
  }
}

export async function POST(request: Request) {
  const auth = await requireAuthenticatedContext(request);
  if (!auth.ok) return auth.response;
  const { supabase, user, requestId } = auth.ctx;

  const body = await parseJsonBody(request, RegisterDeviceSchema, requestId);
  if (!body.ok) return body.response;

  try {
    const { data, error } = await supabase
      .from("devices")
      .insert({
        user_id: user.id,
        name: body.data.name,
        device_type: body.data.deviceType,
        platform: body.data.platform,
        app_version: body.data.appVersion,
      })
      .select("*")
      .single();

    if (error || !data) return jsonError("INTERNAL_ERROR", "Unable to register device.", requestId);

    await recordAuditEvent({
      actorUserId: user.id,
      eventType: "device.registered",
      targetType: "device",
      targetId: data.id,
      requestId,
      metadata: { deviceType: data.device_type, platform: data.platform },
    });

    return jsonOk({ device: toDeviceDTO(data) }, requestId, 201);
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
      .from("devices")
      .update({ status: "REVOKED", revoked_at: new Date().toISOString() })
      .eq("id", id)
      .eq("user_id", user.id)
      .select("*")
      .maybeSingle();

    if (error) return jsonError("INTERNAL_ERROR", "Unable to revoke device.", requestId);
    if (!data) return jsonError("NOT_FOUND", "Device not found.", requestId);

    await recordAuditEvent({
      actorUserId: user.id,
      eventType: "device.revoked",
      targetType: "device",
      targetId: id,
      requestId,
    });

    return jsonOk({ device: toDeviceDTO(data) }, requestId);
  } catch (err) {
    return handleUnexpectedError(err, requestId);
  }
}
