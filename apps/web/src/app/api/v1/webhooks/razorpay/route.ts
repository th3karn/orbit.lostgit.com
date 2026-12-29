import { RazorpayTestAdapter } from "@orbit/billing";
import { createRequestId, jsonError, jsonOk } from "@/server/api-context";

const MAX_WEBHOOK_BYTES = 256 * 1024;

export async function POST(request: Request) {
  const requestId = createRequestId(request);
  let adapter: RazorpayTestAdapter;
  try {
    adapter = new RazorpayTestAdapter(process.env);
  } catch (err) {
    return jsonError(
      "FORBIDDEN",
      err instanceof Error ? err.message : "Live payment webhooks are disabled.",
      requestId,
    );
  }

  if (!adapter.configured) {
    return jsonError(
      "SERVICE_UNAVAILABLE",
      "Razorpay Test Mode credentials are not configured.",
      requestId,
    );
  }

  const signature = request.headers.get("x-razorpay-signature") ?? "";
  const eventId = request.headers.get("x-razorpay-event-id") ?? "";
  const rawBuffer = Buffer.from(await request.arrayBuffer());
  if (rawBuffer.byteLength > MAX_WEBHOOK_BYTES) {
    return jsonError("VALIDATION_ERROR", "Webhook payload exceeds 256 KiB limit.", requestId);
  }

  try {
    const verified = adapter.verifyWebhookRaw({
      rawBody: rawBuffer,
      signatureHeader: signature,
      eventIdHeader: eventId,
    });
    return jsonOk(
      {
        accepted: true,
        eventId: verified.eventId,
        eventType: verified.eventType,
        environment: verified.environment,
        note: "Signature verified. Persistence into payment_webhook_inbox requires live Supabase PostgreSQL.",
      },
      requestId,
    );
  } catch (err) {
    return jsonError(
      "VALIDATION_ERROR",
      err instanceof Error ? err.message : "Webhook signature verification failed.",
      requestId,
    );
  }
}
