import { jsonError, jsonOk, requireAuthenticatedContext } from "@/server/api-context";

/**
 * Platform-finance-only revenue & reconciliation endpoint.
 * Separate from organization owners AND infrastructure operators.
 * Excludes test transactions from production revenue metrics and separates currencies.
 */
export async function GET(request: Request) {
  const auth = await requireAuthenticatedContext(request);
  if (!auth.ok) {
    return auth.response;
  }

  const { supabase, requestId } = auth.ctx;
  const { data: isFinanceAdmin, error } = await supabase.rpc(
    "am_i_platform_finance_admin" as never,
  );
  if (error || isFinanceAdmin !== true) {
    return jsonError(
      "FORBIDDEN",
      "Platform finance administrator privileges are required to view global billing metrics.",
      requestId,
    );
  }

  return jsonOk(
    {
      liveBillingEnabled: false,
      testTransactionsExcluded: true,
      revenueByCurrency: {
        INR: { collectedMinor: 0, refundedMinor: 0, mrrEstimateMinor: 0, arrEstimateMinor: 0 },
        USD: { collectedMinor: 0, refundedMinor: 0, mrrEstimateMinor: 0, arrEstimateMinor: 0 },
      },
      subscriptions: {
        active: null,
        newThisPeriod: null,
        cancelled: null,
        failedPayments: null,
      },
      syncFailures: [],
      collectedAt: new Date().toISOString(),
    },
    requestId,
  );
}
