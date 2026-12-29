import { CreateSnapshotSchema } from "@orbit/cloud-contracts";
import {
  jsonError,
  jsonOk,
  parseJsonBody,
  requireAuthenticatedContext,
} from "@/server/api-context";

export async function GET(request: Request) {
  const auth = await requireAuthenticatedContext(request);
  if (!auth.ok) return auth.response;
  return jsonOk({ snapshots: [] }, auth.ctx.requestId);
}

export async function POST(request: Request) {
  const auth = await requireAuthenticatedContext(request);
  if (!auth.ok) return auth.response;
  const body = await parseJsonBody(request, CreateSnapshotSchema, auth.ctx.requestId);
  if (!body.ok) return body.response;
  return jsonError(
    "SERVICE_UNAVAILABLE",
    "Snapshot creation requires an active runtime worker and configured object storage provider.",
    auth.ctx.requestId,
  );
}
