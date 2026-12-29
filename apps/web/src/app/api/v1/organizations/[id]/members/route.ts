import { UpdateMemberRoleSchema, canRemoveOrDemoteMember } from "@orbit/auth";
import {
  handleUnexpectedError,
  jsonError,
  jsonOk,
  parseJsonBody,
  recordAuditEvent,
  requireAuthenticatedContext,
} from "@/server/api-context";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAuthenticatedContext(request);
  if (!auth.ok) return auth.response;
  const { supabase, requestId } = auth.ctx;
  const { id } = await context.params;

  try {
    const { data, error } = await supabase
      .from("organization_members")
      .select("organization_id, user_id, role, status, joined_at, updated_at")
      .eq("organization_id", id)
      .order("joined_at", { ascending: true });

    if (error) return jsonError("INTERNAL_ERROR", "Unable to load members.", requestId);
    return jsonOk({ members: data ?? [] }, requestId);
  } catch (err) {
    return handleUnexpectedError(err, requestId);
  }
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAuthenticatedContext(request);
  if (!auth.ok) return auth.response;
  const { supabase, user, requestId } = auth.ctx;
  const { id } = await context.params;

  const targetUserId = new URL(request.url).searchParams.get("userId");
  if (!targetUserId) {
    return jsonError("VALIDATION_ERROR", "Missing userId query parameter.", requestId);
  }

  const body = await parseJsonBody(request, UpdateMemberRoleSchema, requestId);
  if (!body.ok) return body.response;

  try {
    const { data: members } = await supabase
      .from("organization_members")
      .select("user_id, role, status")
      .eq("organization_id", id);

    const list = members ?? [];
    const actor = list.find((m) => m.user_id === user.id);
    const target = list.find((m) => m.user_id === targetUserId);
    if (!actor || actor.status !== "ACTIVE") {
      return jsonError("FORBIDDEN", "Active organization membership required.", requestId);
    }
    if (!target) {
      return jsonError("NOT_FOUND", "Organization member not found.", requestId);
    }

    const activeOwnerCount = list.filter((m) => m.role === "OWNER" && m.status === "ACTIVE").length;
    const guard = canRemoveOrDemoteMember({
      actorRole: actor.role,
      targetCurrentRole: target.role,
      ...(body.data.role ? { targetNewRole: body.data.role } : {}),
      activeOwnerCount,
    });
    if (!guard.allowed) {
      return jsonError("FORBIDDEN", guard.reason, requestId);
    }

    const { data, error } = await supabase
      .from("organization_members")
      .update({
        ...(body.data.role ? { role: body.data.role } : {}),
        ...(body.data.status ? { status: body.data.status } : {}),
      })
      .eq("organization_id", id)
      .eq("user_id", targetUserId)
      .select("*")
      .single();

    if (error || !data) {
      return jsonError("INTERNAL_ERROR", "Unable to update member role.", requestId);
    }

    await recordAuditEvent({
      actorUserId: user.id,
      organizationId: id,
      eventType: "organization.member_updated",
      targetType: "organization_member",
      targetId: targetUserId,
      requestId,
      metadata: {
        role: data.role,
        status: data.status,
      },
    });

    return jsonOk({ member: data }, requestId);
  } catch (err) {
    return handleUnexpectedError(err, requestId);
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAuthenticatedContext(request);
  if (!auth.ok) return auth.response;
  const { supabase, user, requestId } = auth.ctx;
  const { id } = await context.params;

  const targetUserId = new URL(request.url).searchParams.get("userId");
  if (!targetUserId) {
    return jsonError("VALIDATION_ERROR", "Missing userId query parameter.", requestId);
  }

  try {
    const { data: members } = await supabase
      .from("organization_members")
      .select("user_id, role, status")
      .eq("organization_id", id);

    const list = members ?? [];
    const actor = list.find((m) => m.user_id === user.id);
    const target = list.find((m) => m.user_id === targetUserId);
    if (!actor || !target) {
      return jsonError("NOT_FOUND", "Organization member not found.", requestId);
    }

    const activeOwnerCount = list.filter((m) => m.role === "OWNER" && m.status === "ACTIVE").length;
    if (targetUserId !== user.id) {
      const guard = canRemoveOrDemoteMember({
        actorRole: actor.role,
        targetCurrentRole: target.role,
        activeOwnerCount,
      });
      if (!guard.allowed) {
        return jsonError("FORBIDDEN", guard.reason, requestId);
      }
    } else if (target.role === "OWNER" && activeOwnerCount <= 1) {
      return jsonError(
        "FORBIDDEN",
        "Cannot leave as sole active owner. Transfer ownership first.",
        requestId,
      );
    }

    const { error } = await supabase
      .from("organization_members")
      .delete()
      .eq("organization_id", id)
      .eq("user_id", targetUserId);
    if (error) return jsonError("INTERNAL_ERROR", "Unable to remove member.", requestId);

    await recordAuditEvent({
      actorUserId: user.id,
      organizationId: id,
      eventType: "organization.member_removed",
      targetType: "organization_member",
      targetId: targetUserId,
      requestId,
    });

    return jsonOk({ removed: true, userId: targetUserId }, requestId);
  } catch (err) {
    return handleUnexpectedError(err, requestId);
  }
}
