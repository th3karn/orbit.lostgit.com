import { ORBIT_PLAN_CATALOG, isCheckoutEnabledForPrice } from "@orbit/billing";
import { createRequestId, jsonOk } from "@/server/api-context";

export async function GET(request: Request) {
  const requestId = createRequestId(request);
  const plans = ORBIT_PLAN_CATALOG.map((plan) => ({
    ...plan,
    checkoutEnabled: plan.prices.some((p) => isCheckoutEnabledForPrice(p)),
  }));

  return jsonOk(
    {
      catalogVersion: "2026-12-v1",
      liveBillingEnabled: false,
      localAndSelfHostFreeForever: true,
      note: "All paid plan prices and allowances are illustrative test defaults pending infrastructure profitability benchmarks.",
      plans,
    },
    requestId,
  );
}
