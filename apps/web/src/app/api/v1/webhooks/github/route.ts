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
  const githubInstallationId = typeof instObj?.id === "number" ? instObj.id : null;
  const githubRepositoryId = typeof repoObj?.id === "number" ? repoObj.id : null;

  const admin = createOrbitAdminClient();
  if (!admin) {
    // Return 503 honestly so GitHub retries later — NEVER report queued:true when nothing was persisted.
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
        const deliveriesTable = () =>
          admin.schema("orbit_private" as never).from("github_webhook_deliveries" as never);
        const jobsTable = () =>
          admin.schema("orbit_private" as never).from("github_sync_jobs" as never);

        const { error: delivErr } = await deliveriesTable().insert({
          delivery_id: rec.deliveryId,
          event_name: rec.eventName,
          action: rec.action,
          github_installation_id: rec.githubInstallationId,
          github_repository_id: rec.githubRepositoryId,
          signature_verified: true,
          status: "RECEIVED",
        } as never);

        let isDuplicate = false;
        if (delivErr) {
          if (delivErr.code !== "23505") {
            throw new Error(`Delivery persistence failed (${delivErr.code ?? "unknown"}).`);
          }
          // Check whether a prior attempt already finished queueing this delivery.
          const { data: existing, error: lookupErr } = await deliveriesTable()
            .select("status")
            .eq("delivery_id", rec.deliveryId)
            .maybeSingle();
          if (lookupErr) {
            throw new Error(`Delivery lookup failed (${lookupErr.code ?? "unknown"}).`);
          }
          const existingRow = existing as { status?: string } | null;
          if (existingRow?.status === "QUEUED") {
            return "duplicate";
          }
          isDuplicate = true;
        }

        const { error: jobErr } = await jobsTable().insert({
          job_type: rec.jobType,
          dedup_key: rec.dedupKey,
          state: "QUEUED",
          payload: {
            delivery_id: rec.deliveryId,
            event_name: rec.eventName,
            action: rec.action,
            github_installation_id: rec.githubInstallationId,
            github_repository_id: rec.githubRepositoryId,
          },
        } as never);
        if (jobErr && jobErr.code !== "23505") {
          throw new Error(`Sync job enqueue failed (${jobErr.code ?? "unknown"}).`);
        }

        const { error: markErr } = await deliveriesTable()
          .update({ status: "QUEUED" } as never)
          .eq("delivery_id", rec.deliveryId);
        if (markErr) {
          throw new Error(`Delivery status update failed (${markErr.code ?? "unknown"}).`);
        }

        return isDuplicate ? "duplicate" : "inserted";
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
