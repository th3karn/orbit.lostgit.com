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

    const { data, error } = await admin
      .schema("orbit_private")
      .from("personal_access_tokens")
      .insert({
        user_id: user.id,
        name: body.data.name,
        token_prefix: prefix,
        token_hash: tokenHash,
        scopes: [...new Set(body.data.scopes)],
        expires_at: expiresAt,
      })
      .select("id, name, token_prefix, scopes, expires_at, created_at")
      .single();

    if (error || !data) {
      return jsonError("INTERNAL_ERROR", "Unable to create personal access token.", requestId);
    }

    await recordAuditEvent({
      actorUserId: user.id,
      eventType: "token.created",
      targetType: "personal_access_token",
      targetId: String(data.id),
      requestId,
      metadata: { prefix, expiresInDays: body.data.expiresInDays },
    });

    // Plaintext token is returned ONCE on creation and is never stored.
    return jsonOk(
      {
        token: data,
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

  const admin = createOrbitAdminClient();
  if (!admin) {
    return jsonError(
      "SERVICE_UNAVAILABLE",
      "Server-only SUPABASE_SECRET_KEY is required to revoke personal access tokens.",
      requestId,
    );
  }

  try {
    const { data, error } = await admin
      .schema("orbit_private")
      .from("personal_access_tokens")
      .update({ revoked_at: new Date().toISOString() })
      .eq("id", id)
      .eq("user_id", user.id)
      .select("id, name, token_prefix, revoked_at")
      .maybeSingle();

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
