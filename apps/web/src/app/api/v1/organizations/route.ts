import { CreateOrganizationSchema } from "@orbit/auth";
import { toOrganizationDTO } from "@orbit/database";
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
  const { supabase, requestId } = auth.ctx;

  try {
    const { data, error } = await supabase
      .from("organizations")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      return jsonError("INTERNAL_ERROR", "Unable to list organizations.", requestId);
    }
    return jsonOk({ organizations: (data ?? []).map(toOrganizationDTO) }, requestId);
  } catch (err) {
    return handleUnexpectedError(err, requestId);
  }
}

export async function POST(request: Request) {
  const auth = await requireAuthenticatedContext(request);
  if (!auth.ok) return auth.response;
  const { supabase, requestId } = auth.ctx;

  const body = await parseJsonBody(request, CreateOrganizationSchema, requestId);
  if (!body.ok) return body.response;

  try {
    const { data, error } = await supabase.rpc("create_organization_with_owner", {
      p_name: body.data.name,
      p_slug: body.data.slug,
      p_description: body.data.description ?? null,
    });

    if (error || !data) {
      if (error?.code === "23505") {
        return jsonError("CONFLICT", "An organization with that slug already exists.", requestId);
      }
      return jsonError("INTERNAL_ERROR", "Failed to create organization.", requestId);
    }

    return jsonOk({ organization: toOrganizationDTO(data) }, requestId, 201);
  } catch (err) {
    return handleUnexpectedError(err, requestId);
  }
}
