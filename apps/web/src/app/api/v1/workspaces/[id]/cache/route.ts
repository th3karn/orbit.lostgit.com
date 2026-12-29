import { jsonOk, requireAuthenticatedContext } from "@/server/api-context";

export async function GET(request: Request) {
  const auth = await requireAuthenticatedContext(request);
  if (!auth.ok) return auth.response;
  return jsonOk(
    {
      layers: {
        dependencies: { hits: 0, misses: 0, status: "UNAVAILABLE" },
        frameworkCache: { hits: 0, misses: 0, status: "UNAVAILABLE" },
        taskOutputs: { hits: 0, misses: 0, status: "UNAVAILABLE" },
      },
      note: "No live remote cache metrics available; local two-worker cache verification runs via pnpm test:build-cache.",
    },
    auth.ctx.requestId,
  );
}
