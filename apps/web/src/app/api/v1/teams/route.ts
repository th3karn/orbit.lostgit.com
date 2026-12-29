import { CreateTeamSchema, authorize } from "@orbit/auth";
import { toTeamDTO } from "@orbit/database";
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
  const { supabase, requestId } = auth.ctx;
  const orgId = new URL(request.url).searchParams.get("organizationId");

  try {
    let query = supabase.from("teams").select("*").order("created_at", { ascending: false });
    if (orgId) {
      query = query.eq("organization_id", orgId);
    }
    const { data, error } = await query;
    if (error) return jsonError("INTERNAL_ERROR", "Unable to list teams.", requestId);
    return jsonOk({ teams: (data ?? []).map(toTeamDTO) }, requestId);
  } catch (err) {
    return handleUnexpectedError(err, requestId);
  }
}

export async function POST(request: Request) {
  const auth = await requireAuthenticatedContext(request);
  if (!auth.ok) return auth.response;
  const { supabase, user, requestId } = auth.ctx;

  const body = await parseJsonBody(request, CreateTeamSchema, requestId);
  if (!body.ok) return body.response;

  try {
    const { data: membership } = await supabase
      .from("organization_members")
      .select("role, status")
      .eq("organization_id", body.data.organizationId)
      .eq("user_id", user.id)
      .maybeSingle();

    const decision = authorize(
      membership ? { userId: user.id, role: membership.role, status: membership.status } : null,
      "teams:create",
    );
    if (!decision.allowed) return jsonError("FORBIDDEN", decision.reason, requestId);

    const { data, error } = await supabase
      .from("teams")
      .insert({
        organization_id: body.data.organizationId,
        name: body.data.name,
        slug: body.data.slug,
        description: body.data.description ?? null,
        created_by: user.id,
      })
      .select("*")
      .single();

    if (error || !data) {
      return jsonError(
        error?.code === "23505" ? "CONFLICT" : "INTERNAL_ERROR",
        error?.code === "23505"
          ? "A team with that slug already exists in this organization."
          : "Unable to create team.",
        requestId,
      );
    }

    await recordAuditEvent({
      actorUserId: user.id,
      organizationId: body.data.organizationId,
      eventType: "team.created",
      targetType: "team",
      targetId: data.id,
      requestId,
    });

    return jsonOk({ team: toTeamDTO(data) }, requestId, 201);
  } catch (err) {
    return handleUnexpectedError(err, requestId);
  }
}
