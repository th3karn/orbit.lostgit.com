import crypto from "node:crypto";
import { InviteMemberSchema, authorize } from "@orbit/auth";
import {
  handleUnexpectedError,
  jsonError,
  jsonOk,
  parseJsonBody,
  recordAuditEvent,
  requireAuthenticatedContext,
  sha256Hex,
} from "@/server/api-context";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAuthenticatedContext(request);
  if (!auth.ok) return auth.response;
  const { supabase, requestId } = auth.ctx;
  const { id } = await context.params;

  try {
    const { data, error } = await supabase
      .from("organization_invitations")
      .select("id, organization_id, email, role, status, expires_at, created_at")
      .eq("organization_id", id)
      .order("created_at", { ascending: false });

    if (error) return jsonError("INTERNAL_ERROR", "Unable to load invitations.", requestId);
    return jsonOk({ invitations: data ?? [] }, requestId);
  } catch (err) {
    return handleUnexpectedError(err, requestId);
  }
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAuthenticatedContext(request);
  if (!auth.ok) return auth.response;
  const { supabase, user, requestId } = auth.ctx;
  const { id } = await context.params;

  const body = await parseJsonBody(request, InviteMemberSchema, requestId);
  if (!body.ok) return body.response;

  try {
    const { data: membership } = await supabase
      .from("organization_members")
      .select("role, status")
      .eq("organization_id", id)
      .eq("user_id", user.id)
      .maybeSingle();

    const decision = authorize(
      membership ? { userId: user.id, role: membership.role, status: membership.status } : null,
      "members:invite",
    );
    if (!decision.allowed) return jsonError("FORBIDDEN", decision.reason, requestId);

    // Store ONLY SHA-256 hash of the invitation token; never persist raw secrets.
    const rawToken = crypto.randomBytes(24).toString("base64url");
    const tokenHash = sha256Hex(rawToken);
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

    const { data, error } = await supabase
      .from("organization_invitations")
      .insert({
        organization_id: id,
        email: body.data.email,
        role: body.data.role,
        token_hash: tokenHash,
        invited_by: user.id,
        expires_at: expiresAt,
      })
      .select("id, organization_id, email, role, status, expires_at, created_at")
      .single();

    if (error || !data) {
      return jsonError("INTERNAL_ERROR", "Unable to create invitation.", requestId);
    }

    await recordAuditEvent({
      actorUserId: user.id,
      organizationId: id,
      eventType: "organization.invitation_created",
      targetType: "invitation",
      targetId: data.id,
      requestId,
      metadata: { role: body.data.role },
    });

    return jsonOk(
      {
        invitation: data,
        emailDelivery: "not-sent-smtp-unconfigured",
        note: "Email dispatch requires configured Supabase Auth SMTP settings. The invite record is stored with a hashed token.",
      },
      requestId,
      201,
    );
  } catch (err) {
    return handleUnexpectedError(err, requestId);
  }
}
