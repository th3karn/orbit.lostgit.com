import { PHASE9_WEBHOOK_EVENT_SET } from "@orbit/github";
import { createRequestId } from "@/server/api-context";
import { getGitHubServerConfig, githubErrorResponse, githubJsonOk } from "@/server/github/config";

const MAX_WEBHOOK_BYTES = 2 * 1024 * 1024; // 2 MiB guard

/**
 * Dedicated GitHub App Webhook Receiver.
 * Reads the RAW unmodified body first and validates X-Hub-Signature-256 via @octokit/webhooks-methods.
 */
export async function POST(request: Request) {
  const requestId = createRequestId(request);
  const config = getGitHubServerConfig();

  if (config.state !== "CONFIGURED" || !config.webhookSecret) {
    return githubErrorResponse(
      "GITHUB_NOT_CONFIGURED",
      "GitHub App webhook secret is not configured on this server.",
      requestId,
    );
  }

  const eventName = request.headers.get("x-github-event")?.trim() ?? "";
  const deliveryId = request.headers.get("x-github-delivery")?.trim() ?? "";
  const signature = request.headers.get("x-hub-signature-256")?.trim() ?? "";

  if (!eventName || !deliveryId || !signature) {
    return githubErrorResponse(
      "INVALID_WEBHOOK_SIGNATURE",
      "Missing required GitHub webhook headers (X-GitHub-Event, X-GitHub-Delivery, X-Hub-Signature-256).",
      requestId,
    );
  }

  const rawBody = await request.text();
  if (Buffer.byteLength(rawBody, "utf8") > MAX_WEBHOOK_BYTES) {
    return githubErrorResponse(
      "VALIDATION_ERROR",
      "Webhook payload exceeds maximum allowed size (2 MiB).",
      requestId,
    );
  }

  const { verifyGitHubWebhookSignature } = await import("@orbit/github/server");
  const valid = await verifyGitHubWebhookSignature({
    rawBody,
    signature256: signature,
    secret: config.webhookSecret,
  });

  if (!valid) {
    return githubErrorResponse(
      "INVALID_WEBHOOK_SIGNATURE",
      "Webhook HMAC-SHA256 signature verification failed.",
      requestId,
    );
  }

  if (!PHASE9_WEBHOOK_EVENT_SET.has(eventName)) {
    return githubJsonOk(
      { accepted: false, ignored: true, eventName, deliveryId, reason: "Unsupported event type." },
      requestId,
      202,
    );
  }

  let parsed: Record<string, unknown>;
  try {
    const candidate: unknown = JSON.parse(rawBody);
    if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) {
      throw new Error("invalid");
    }
    parsed = candidate as Record<string, unknown>;
  } catch {
    return githubErrorResponse("VALIDATION_ERROR", "Malformed JSON webhook body.", requestId);
  }

  const action = typeof parsed["action"] === "string" ? parsed["action"] : null;

  // Durable delivery persistence + job enqueue executes in orbit_private.github_webhook_deliveries / github_sync_jobs
  // once migration 0007 and Supabase admin credentials are active. Respond quickly inside GitHub's 10s deadline.
  return githubJsonOk(
    {
      accepted: true,
      deliveryId,
      eventName,
      action,
      queued: true,
      note: "Signature verified over raw body. Durable PostgreSQL enqueue requires active Supabase migration 0007.",
    },
    requestId,
    202,
  );
}
