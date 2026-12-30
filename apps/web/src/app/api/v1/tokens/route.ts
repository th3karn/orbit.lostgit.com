import crypto from "node:crypto";
import { CreatePersonalAccessTokenSchema, ORBIT_PAT_PREFIX, extractTokenPrefix } from "@orbit/auth";
import { createOrbitAdminClient } from "@/lib/supabase/admin";
import {
  handleUnexpectedError,
  jsonError,
  jsonOk,
  parseJsonBody,
  recordAuditEvent,
  requireAuthenticatedContext,
  sha256Hex,
} from "@/server/api-context";

export async function GET(request: Request) {
  const auth = await requireAuthenticatedContext(request);
  if (!auth.ok) return auth.response;
  const { supabase, user, requestId } = auth.ctx;

  try {
    const { data, error } = await supabase
      .from("personal_access_tokens_public")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false });

    if (error) return jsonError("INTERNAL_ERROR", "Unable to list access tokens.", requestId);
    return jsonOk({ tokens: data ?? [] }, requestId);
  } catch (err) {
    return handleUnexpectedError(err, requestId);
  }
}

export async function POST(request: Request) {
  const auth = await requireAuthenticatedContext(request);
  if (!auth.ok) return auth.response;
  const { user, requestId } = auth.ctx;

  const body = await parseJsonBody(request, CreatePersonalAccessTokenSchema, requestId);
  if (!body.ok) return body.response;

  const admin = createOrbitAdminClient();
  if (!admin) {
    return jsonError(
      "SERVICE_UNAVAILABLE",
      "Server-only SUPABASE_SECRET_KEY is required to mint hashed personal access tokens.",
      requestId,
    );
  }

  try {
    const plaintext = `${ORBIT_PAT_PREFIX}${crypto.randomBytes(32).toString("base64url")}`;
    const prefix = extractTokenPrefix(plaintext);
    const tokenHash = sha256Hex(plaintext);
    const expiresAt = new Date(
      Date.now() + body.data.expiresInDays * 24 * 60 * 60 * 1000,
    ).toISOString();

    const { data, error } = await admin.rpc("orbit_create_personal_access_token", {
      p_user_id: user.id,
      p_name: body.data.name,
      p_token_prefix: prefix,
      p_token_hash: tokenHash,
      p_scopes: [...new Set(body.data.scopes)],
      p_expires_at: expiresAt,
    });

    if (error || !data || typeof data !== "object" || Array.isArray(data)) {
      return jsonError("INTERNAL_ERROR", "Unable to create personal access token.", requestId);
    }

    const created = data as Record<string, unknown>;
    await recordAuditEvent({
      actorUserId: user.id,
      eventType: "token.created",
      targetType: "personal_access_token",
      targetId: String(created["id"]),
      requestId,
      metadata: { prefix, expiresInDays: body.data.expiresInDays },
    });

    // Plaintext token is returned ONCE on creation and is never stored.
    return jsonOk(
      {
        token: created,
        plaintextToken: plaintext,
        notice: "Copy this token now. It will not be shown again.",
      },
      requestId,
      201,
    );
  } catch (err) {
    return handleUnexpectedError(err, requestId);
  }
}

export async function DELETE(request: Request) {
  const auth = await requireAuthenticatedContext(request);
  if (!auth.ok) return auth.response;
  const { user, requestId } = auth.ctx;

  const id = new URL(request.url).searchParams.get("id");
  if (!id) return jsonError("VALIDATION_ERROR", "Missing id query parameter.", requestId);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    return jsonError("VALIDATION_ERROR", "Invalid token id format.", requestId);
  }

  const admin = createOrbitAdminClient();
  if (!admin) {
    return jsonError(
      "SERVICE_UNAVAILABLE",
      "Server-only SUPABASE_SECRET_KEY is required to revoke personal access tokens.",
      requestId,
    );
  }

  try {
    const { data, error } = await admin.rpc("orbit_revoke_personal_access_token", {
      p_user_id: user.id,
      p_token_id: id,
    });

    if (error) return jsonError("INTERNAL_ERROR", "Unable to revoke token.", requestId);
    if (!data) return jsonError("NOT_FOUND", "Token not found.", requestId);

    await recordAuditEvent({
      actorUserId: user.id,
      eventType: "token.revoked",
      targetType: "personal_access_token",
      targetId: id,
      requestId,
    });

    return jsonOk({ token: data }, requestId);
  } catch (err) {
    return handleUnexpectedError(err, requestId);
  }
}
