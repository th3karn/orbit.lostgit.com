import { UpdateOrganizationSchema, authorize } from "@orbit/auth";
import { toOrganizationDTO } from "@orbit/database";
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
      .from("organizations")
      .select("*")
      .eq("id", id)
      .maybeSingle();

    if (error) return jsonError("INTERNAL_ERROR", "Unable to load organization.", requestId);
    if (!data) return jsonError("NOT_FOUND", "Organization not found.", requestId);
    return jsonOk({ organization: toOrganizationDTO(data) }, requestId);
  } catch (err) {
    return handleUnexpectedError(err, requestId);
  }
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAuthenticatedContext(request);
  if (!auth.ok) return auth.response;
  const { supabase, user, requestId } = auth.ctx;
  const { id } = await context.params;

  const body = await parseJsonBody(request, UpdateOrganizationSchema, requestId);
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
      "organization:update",
    );
    if (!decision.allowed) {
      return jsonError(
        decision.code === "UNAUTHENTICATED" ? "UNAUTHENTICATED" : "FORBIDDEN",
        decision.reason,
        requestId,
      );
    }

    const { data, error } = await supabase
      .from("organizations")
      .update({
        ...(body.data.name !== undefined ? { name: body.data.name } : {}),
        ...(body.data.slug !== undefined ? { slug: body.data.slug } : {}),
        ...(body.data.description !== undefined ? { description: body.data.description } : {}),
      })
      .eq("id", id)
      .select("*")
      .single();

    if (error || !data) {
      return jsonError(
        error?.code === "23505" ? "CONFLICT" : "INTERNAL_ERROR",
        error?.code === "23505"
          ? "That organization slug is already in use."
          : "Unable to update organization.",
        requestId,
      );
    }

    await recordAuditEvent({
      actorUserId: user.id,
      organizationId: id,
      eventType: "organization.updated",
      targetType: "organization",
      targetId: id,
      requestId,
    });

    return jsonOk({ organization: toOrganizationDTO(data) }, requestId);
  } catch (err) {
    return handleUnexpectedError(err, requestId);
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAuthenticatedContext(request);
  if (!auth.ok) return auth.response;
  const { supabase, user, requestId } = auth.ctx;
  const { id } = await context.params;

  try {
    const { data: membership } = await supabase
      .from("organization_members")
      .select("role, status")
      .eq("organization_id", id)
      .eq("user_id", user.id)
      .maybeSingle();

    const decision = authorize(
      membership ? { userId: user.id, role: membership.role, status: membership.status } : null,
      "organization:delete",
    );
    if (!decision.allowed) {
      return jsonError("FORBIDDEN", decision.reason, requestId);
    }

    const { error } = await supabase.from("organizations").delete().eq("id", id);
    if (error) return jsonError("INTERNAL_ERROR", "Unable to delete organization.", requestId);

    await recordAuditEvent({
      actorUserId: user.id,
      eventType: "organization.deleted",
      targetType: "organization",
      targetId: id,
      requestId,
    });

    return jsonOk({ deleted: true, id }, requestId);
  } catch (err) {
    return handleUnexpectedError(err, requestId);
  }
}
