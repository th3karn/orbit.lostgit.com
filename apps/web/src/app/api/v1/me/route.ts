import { ProfileUpdateSchema } from "@orbit/auth";
import { toProfileDTO } from "@orbit/database";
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
      .from("profiles")
      .select("*")
      .eq("id", user.id)
      .maybeSingle();

    if (error) {
      return jsonError("INTERNAL_ERROR", "Unable to load profile.", requestId);
    }
    if (!data) {
      const displayName =
        typeof user.user_metadata?.display_name === "string"
          ? user.user_metadata.display_name.slice(0, 80)
          : (user.email?.split("@")[0]?.slice(0, 80) ?? "Orbit Developer");
      const { data: created, error: createError } = await supabase
        .from("profiles")
        .upsert({ id: user.id, display_name: displayName }, { onConflict: "id" })
        .select("*")
        .single();
      if (createError || !created) {
        return jsonError("INTERNAL_ERROR", "Unable to initialize profile.", requestId);
      }
      return jsonOk({ email: user.email ?? null, profile: toProfileDTO(created) }, requestId);
    }

    return jsonOk({ email: user.email ?? null, profile: toProfileDTO(data) }, requestId);
  } catch (err) {
    return handleUnexpectedError(err, requestId);
  }
}

export async function PATCH(request: Request) {
  const auth = await requireAuthenticatedContext(request);
  if (!auth.ok) return auth.response;
  const { supabase, user, requestId } = auth.ctx;

  const body = await parseJsonBody(request, ProfileUpdateSchema, requestId);
  if (!body.ok) return body.response;

  try {
    const patch: {
      display_name?: string;
      username?: string;
      bio?: string | null;
      timezone?: string;
      locale?: string;
    } = {};
    if (body.data.displayName !== undefined) patch.display_name = body.data.displayName;
    if (body.data.username !== undefined) patch.username = body.data.username;
    if (body.data.bio !== undefined) patch.bio = body.data.bio;
    if (body.data.timezone !== undefined) patch.timezone = body.data.timezone;
    if (body.data.locale !== undefined) patch.locale = body.data.locale;

    const { data, error } = await supabase
      .from("profiles")
      .update(patch)
      .eq("id", user.id)
      .select("*")
      .single();

    if (error) {
      if (error.code === "23505") {
        return jsonError("CONFLICT", "That username is already taken.", requestId);
      }
      return jsonError("INTERNAL_ERROR", "Failed to update profile.", requestId);
    }

    await recordAuditEvent({
      actorUserId: user.id,
      eventType: "profile.updated",
      targetType: "profile",
      targetId: user.id,
      requestId,
    });

    return jsonOk({ profile: toProfileDTO(data) }, requestId);
  } catch (err) {
    return handleUnexpectedError(err, requestId);
  }
}
