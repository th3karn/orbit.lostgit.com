import { CreateCloudProjectSchema } from "@orbit/auth";
import { toCloudProjectDTO } from "@orbit/database";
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
      .from("cloud_projects")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) return jsonError("INTERNAL_ERROR", "Unable to list cloud projects.", requestId);
    return jsonOk({ projects: (data ?? []).map(toCloudProjectDTO) }, requestId);
  } catch (err) {
    return handleUnexpectedError(err, requestId);
  }
}

export async function POST(request: Request) {
  const auth = await requireAuthenticatedContext(request);
  if (!auth.ok) return auth.response;
  const { supabase, user, requestId } = auth.ctx;

  const body = await parseJsonBody(request, CreateCloudProjectSchema, requestId);
  if (!body.ok) return body.response;

  try {
    const { data: workspace } = await supabase
      .from("workspaces")
      .select("id, organization_id")
      .eq("id", body.data.workspaceId)
      .maybeSingle();

    if (!workspace) {
      return jsonError("NOT_FOUND", "Target workspace not found or not accessible.", requestId);
    }

    const { data, error } = await supabase
      .from("cloud_projects")
      .insert({
        workspace_id: workspace.id,
        owner_user_id: user.id,
        organization_id: workspace.organization_id,
        name: body.data.name,
        repository_url: body.data.repositoryUrl ?? null,
        framework: body.data.framework ?? null,
        package_manager: body.data.packageManager,
      })
      .select("*")
      .single();

    if (error || !data) {
      return jsonError("INTERNAL_ERROR", "Unable to register cloud project metadata.", requestId);
    }

    await recordAuditEvent({
      actorUserId: user.id,
      organizationId: workspace.organization_id,
      eventType: "cloud_project.registered",
      targetType: "cloud_project",
      targetId: data.id,
      requestId,
    });

    return jsonOk({ project: toCloudProjectDTO(data) }, requestId, 201);
  } catch (err) {
    return handleUnexpectedError(err, requestId);
  }
}
