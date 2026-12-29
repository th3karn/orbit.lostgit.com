import { jsonOk, requireAuthenticatedContext } from "@/server/api-context";

export async function GET(request: Request) {
  const auth = await requireAuthenticatedContext(request);
  if (!auth.ok) return auth.response;
  return jsonOk(
    {
      samples: [],
      quality: "UNAVAILABLE",
      note: "No live runtime usage samples available (unavailable measurements are never reported as zero).",
    },
    auth.ctx.requestId,
  );
}
