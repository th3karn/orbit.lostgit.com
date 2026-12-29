import { jsonOk, requireAuthenticatedContext } from "@/server/api-context";

export async function GET(request: Request) {
  const auth = await requireAuthenticatedContext(request);
  if (!auth.ok) {
    return auth.response;
  }

  return jsonOk(
    {
      planId: "cloud-free",
      accessState: "active",
      liveBillingEnabled: false,
      overageCapMinor: 0,
      overageConsentGiven: false,
      cancelAtPeriodEnd: false,
      providerConfigured: false,
      note: "No live payment processor is configured. Local CLI, Desktop, and self-hosting remain free forever.",
    },
    auth.ctx.requestId,
  );
}
