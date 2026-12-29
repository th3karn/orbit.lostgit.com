import { UserPreferencesUpdateSchema } from "@orbit/auth";
import { toUserPreferencesDTO } from "@orbit/database";
import {
  handleUnexpectedError,
  jsonError,
  jsonOk,
  parseJsonBody,
  requireAuthenticatedContext,
} from "@/server/api-context";

export async function GET(request: Request) {
  const auth = await requireAuthenticatedContext(request);
  if (!auth.ok) return auth.response;
  const { supabase, user, requestId } = auth.ctx;

  try {
    const { data, error } = await supabase
      .from("user_preferences")
      .select("*")
      .eq("user_id", user.id)
      .maybeSingle();

    if (error) {
      return jsonError("INTERNAL_ERROR", "Unable to load preferences.", requestId);
    }
    if (!data) {
      const { data: created, error: createError } = await supabase
        .from("user_preferences")
        .upsert({ user_id: user.id }, { onConflict: "user_id" })
        .select("*")
        .single();
      if (createError || !created) {
        return jsonError("INTERNAL_ERROR", "Unable to initialize preferences.", requestId);
      }
      return jsonOk({ preferences: toUserPreferencesDTO(created) }, requestId);
    }

    return jsonOk({ preferences: toUserPreferencesDTO(data) }, requestId);
  } catch (err) {
    return handleUnexpectedError(err, requestId);
  }
}

export async function PATCH(request: Request) {
  const auth = await requireAuthenticatedContext(request);
  if (!auth.ok) return auth.response;
  const { supabase, user, requestId } = auth.ctx;

  const body = await parseJsonBody(request, UserPreferencesUpdateSchema, requestId);
  if (!body.ok) return body.response;

  try {
    const { data: current } = await supabase
      .from("user_preferences")
      .select("*")
      .eq("user_id", user.id)
      .maybeSingle();

    const currentRevision = current?.revision ?? 0;
    if (
      body.data.expectedRevision !== undefined &&
      body.data.expectedRevision !== currentRevision
    ) {
      return jsonError(
        "CONFLICT",
        "Preferences were updated from another session or device. Reload and retry.",
        requestId,
        { currentRevision },
      );
    }

    const payload = {
      user_id: user.id,
      ...(body.data.theme !== undefined ? { theme: body.data.theme } : {}),
      ...(body.data.byteUnit !== undefined ? { byte_unit: body.data.byteUnit } : {}),
      ...(body.data.compactDensity !== undefined
        ? { compact_density: body.data.compactDensity }
        : {}),
      ...(body.data.cloudSyncEnabled !== undefined
        ? { cloud_sync_enabled: body.data.cloudSyncEnabled }
        : {}),
      ...(body.data.emailSecurityAlerts !== undefined
        ? { email_security_alerts: body.data.emailSecurityAlerts }
        : {}),
      ...(body.data.emailProductUpdates !== undefined
        ? { email_product_updates: body.data.emailProductUpdates }
        : {}),
      ...(body.data.defaultOrganizationId !== undefined
        ? { default_organization_id: body.data.defaultOrganizationId }
        : {}),
      revision: currentRevision + 1,
    };

    const { data, error } = await supabase
      .from("user_preferences")
      .upsert(payload, { onConflict: "user_id" })
      .select("*")
      .single();

    if (error || !data) {
      return jsonError("INTERNAL_ERROR", "Failed to save preferences.", requestId);
    }

    return jsonOk({ preferences: toUserPreferencesDTO(data) }, requestId);
  } catch (err) {
    return handleUnexpectedError(err, requestId);
  }
}
