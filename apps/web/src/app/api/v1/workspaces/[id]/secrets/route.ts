import { WorkspaceSecretRefCreateSchema } from "@orbit/cloud-contracts";
import {
  jsonError,
  jsonOk,
  parseJsonBody,
  requireAuthenticatedContext,
} from "@/server/api-context";

export async function GET(request: Request) {
  const auth = await requireAuthenticatedContext(request);
  if (!auth.ok) return auth.response;
  // Never returns raw secret values — names/metadata only.
  return jsonOk({ secretNames: [] }, auth.ctx.requestId);
}

export async function POST(request: Request) {
  const auth = await requireAuthenticatedContext(request);
  if (!auth.ok) return auth.response;
  const body = await parseJsonBody(request, WorkspaceSecretRefCreateSchema, auth.ctx.requestId);
  if (!body.ok) return body.response;
  return jsonError(
    "SERVICE_UNAVAILABLE",
    "Secret persistence is disabled until secure external secret storage is configured.",
    auth.ctx.requestId,
  );
}
