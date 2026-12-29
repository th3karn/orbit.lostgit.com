import { CreateWorkspaceSchema } from "@orbit/auth";
import { toWorkspaceDTO } from "@orbit/database";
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

  try {
    const { data, error } = await supabase
      .from("workspaces")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) return jsonError("INTERNAL_ERROR", "Unable to list workspaces.", requestId);
    return jsonOk(
      {
        workspaces: (data ?? []).map(toWorkspaceDTO),
        executionStatus: "planned-not-enabled",
      },
      requestId,
    );
  } catch (err) {
    return handleUnexpectedError(err, requestId);
  }
}

export async function POST(request: Request) {
  const auth = await requireAuthenticatedContext(request);
  if (!auth.ok) return auth.response;
  const { supabase, user, requestId } = auth.ctx;

  const body = await parseJsonBody(request, CreateWorkspaceSchema, requestId);
  if (!body.ok) return body.response;

  try {
    const { data, error } = await supabase
      .from("workspaces")
      .insert({
        owner_user_id: user.id,
        organization_id: body.data.organizationId ?? null,
        name: body.data.name,
        slug: body.data.slug,
        description: body.data.description ?? null,
        visibility: body.data.visibility,
        status: "PLANNED",
      })
      .select("*")
      .single();

    if (error || !data) {
      return jsonError(
        error?.code === "23505" ? "CONFLICT" : "INTERNAL_ERROR",
        error?.code === "23505"
          ? "Workspace slug already exists in this scope."
          : "Unable to create workspace metadata record.",
        requestId,
      );
    }

    await recordAuditEvent({
      actorUserId: user.id,
      organizationId: data.organization_id,
      eventType: "workspace.created",
      targetType: "workspace",
      targetId: data.id,
      requestId,
    });

    return jsonOk({ workspace: toWorkspaceDTO(data) }, requestId, 201);
  } catch (err) {
    return handleUnexpectedError(err, requestId);
  }
}
