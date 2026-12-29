import { jsonOk, requireAuthenticatedContext } from "@/server/api-context";

export async function GET(request: Request) {
  const auth = await requireAuthenticatedContext(request);
  if (!auth.ok) {
    return auth.response;
  }

  return jsonOk(
    {
      periodKey: new Date().toISOString().slice(0, 7),
      currency: "INR",
      estimatedAmountMinor: 0,
      finalizedAmountMinor: 0,
      isEstimate: true,
      resources: [
        {
          resource: "build_seconds",
          limit: 6000,
          used: null,
          reserved: null,
          note: "Live worker usage metering requires an active Supabase + build worker deployment.",
        },
        {
          resource: "storage_bytes",
          limit: 1024 * 1024 * 1024,
          used: null,
          reserved: null,
          note: "Unavailable until live object storage accounting is connected.",
        },
      ],
    },
    auth.ctx.requestId,
  );
}
