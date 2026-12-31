import { PHASE9_WEBHOOK_EVENT_SET } from "@orbit/github";
import { createRequestId } from "@/server/api-context";
import { getGitHubServerConfig, githubErrorResponse, githubJsonOk } from "@/server/github/config";
import { createOrbitAdminClient } from "@/lib/supabase/admin";

const MAX_WEBHOOK_BYTES = 2 * 1024 * 1024; // 2 MiB guard

/**
 * Dedicated GitHub App Webhook Receiver.
 * Reads the RAW unmodified body first, validates X-Hub-Signature-256 via @octokit/webhooks-methods,
 * and returns 503 honestly whenever durable persistence is unavailable or fails.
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

  const declaredLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_WEBHOOK_BYTES) {
    return githubErrorResponse(
      "VALIDATION_ERROR",
      "Webhook payload exceeds maximum allowed size (2 MiB).",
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

  const { verifyGitHubWebhookSignature, persistWebhookDeliveryAndEnqueue } =
    await import("@orbit/github/server");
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
  const instObj = parsed["installation"] as { id?: unknown } | undefined;
  const repoObj = parsed["repository"] as { id?: unknown } | undefined;
  const githubInstallationId =
    typeof instObj?.id === "number" && Number.isSafeInteger(instObj.id) && instObj.id > 0
      ? instObj.id
      : null;
  const githubRepositoryId =
    typeof repoObj?.id === "number" && Number.isSafeInteger(repoObj.id) && repoObj.id > 0
      ? repoObj.id
      : null;

  const admin = createOrbitAdminClient();
  if (!admin) {
    // Return 503 honestly; failed deliveries must be redelivered after recovery.
    return githubErrorResponse(
      "SERVICE_UNAVAILABLE",
      "Durable database persistence is unavailable; webhook delivery was not queued.",
      requestId,
    );
  }

  const persistResult = await persistWebhookDeliveryAndEnqueue({
    deliveryId,
    eventName,
    action,
    githubInstallationId,
    githubRepositoryId,
    store: {
      async insertDeliveryAndEnqueueJob(rec) {
        const { data, error } = await admin.rpc("orbit_github_enqueue_webhook", {
          p_delivery_id: rec.deliveryId,
          p_event_name: rec.eventName,
          p_action: rec.action,
          p_installation_id: rec.githubInstallationId,
          p_repository_id: rec.githubRepositoryId,
          p_job_type: rec.jobType,
          p_dedup_key: rec.dedupKey,
        });
        if (error || (data !== "inserted" && data !== "duplicate")) {
          throw new Error("Durable GitHub webhook enqueue failed.");
        }
        return data;
      },
    },
  });

  if (!persistResult.ok) {
    return githubErrorResponse("SERVICE_UNAVAILABLE", persistResult.error, requestId);
  }

  return githubJsonOk(
    {
      accepted: true,
      deliveryId,
      eventName,
      action,
      duplicate: persistResult.duplicate,
      queued: persistResult.queued,
      jobType: persistResult.jobType,
    },
    requestId,
    persistResult.duplicate ? 200 : 202,
  );
}
