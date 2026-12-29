import { BUILD_FRAMEWORK_ADAPTERS, BuildRequestSubmitSchema } from "@orbit/build-contracts";
import {
  jsonError,
  jsonOk,
  parseJsonBody,
  requireAuthenticatedContext,
} from "@/server/api-context";

export async function GET(request: Request) {
  const auth = await requireAuthenticatedContext(request);
  if (!auth.ok) return auth.response;
  return jsonOk(
    {
      builds: [],
      adapters: Object.keys(BUILD_FRAMEWORK_ADAPTERS),
      note: "Remote build execution requires migration 0010 and an active isolated build worker.",
    },
    auth.ctx.requestId,
  );
}

export async function POST(request: Request) {
  const auth = await requireAuthenticatedContext(request);
  if (!auth.ok) return auth.response;
  const body = await parseJsonBody(request, BuildRequestSubmitSchema, auth.ctx.requestId);
  if (!body.ok) return body.response;
  return jsonError(
    "SERVICE_UNAVAILABLE",
    "Remote build submission requires migration 0010, isolated runtime workers, and configured artifact storage. Local disposable verification runs via pnpm test:builds.",
    auth.ctx.requestId,
  );
}
