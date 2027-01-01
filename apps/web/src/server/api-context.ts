import crypto from "node:crypto";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import {
  AUTH_ERROR_HTTP_STATUS,
  OrbitAuthError,
  createErrorEnvelope,
  createSuccessEnvelope,
  describeCloudState,
  type AuthErrorCode,
} from "@orbit/auth";
import type { Database } from "@orbit/database";
import { createOrbitAdminClient } from "@/lib/supabase/admin";
import { getServerSupabaseEnv } from "@/lib/supabase/env";
import { createOrbitServerClient } from "@/lib/supabase/server";

export interface AuthenticatedApiContext {
  readonly requestId: string;
  readonly user: User;
  readonly supabase: SupabaseClient<Database>;
}

export function createRequestId(request: Request): string {
  const headerId = request.headers.get("x-request-id")?.trim();
  if (headerId && /^[A-Za-z0-9_-]{8,64}$/.test(headerId)) {
    return headerId;
  }
  return crypto.randomUUID();
}

export function sha256Hex(value: string): string {
  return crypto.createHash("sha256").update(value, "utf8").digest("hex");
}

export function jsonOk<T>(data: T, requestId: string, status = 200) {
  return NextResponse.json(createSuccessEnvelope(data, requestId), {
    status,
    headers: { "x-request-id": requestId },
  });
}

export function jsonError(
  code: AuthErrorCode,
  message: string,
  requestId: string,
  details?: Readonly<Record<string, unknown>>,
) {
  return NextResponse.json(createErrorEnvelope(code, message, requestId, details), {
    status: AUTH_ERROR_HTTP_STATUS[code],
    headers: { "x-request-id": requestId },
  });
}

export async function requireAuthenticatedContext(
  request: Request,
): Promise<{ ok: true; ctx: AuthenticatedApiContext } | { ok: false; response: NextResponse }> {
  const requestId = createRequestId(request);
  const env = getServerSupabaseEnv();

  if (env.state !== "CLOUD_CONFIGURED") {
    return {
      ok: false,
      response: jsonError("SERVICE_UNAVAILABLE", describeCloudState(env.state), requestId, {
        cloudState: env.state,
      }),
    };
  }

  const supabase = await createOrbitServerClient();
  if (!supabase) {
    return {
      ok: false,
      response: jsonError("SERVICE_UNAVAILABLE", describeCloudState(env.state), requestId),
    };
  }

  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) {
    return {
      ok: false,
      response: jsonError(
        "UNAUTHENTICATED",
        "Authentication is required to access this endpoint.",
        requestId,
      ),
    };
  }

  return {
    ok: true,
    ctx: { requestId, user: data.user, supabase },
  };
}

export async function parseJsonBody<T>(
  request: Request,
  schema: {
    safeParse: (
      input: unknown,
    ) => { success: true; data: T } | { success: false; error: { flatten: () => unknown } };
  },
  requestId: string,
): Promise<{ ok: true; data: T } | { ok: false; response: NextResponse }> {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return {
      ok: false,
      response: jsonError("VALIDATION_ERROR", "Request body must be valid JSON.", requestId),
    };
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      response: jsonError("VALIDATION_ERROR", "Invalid request payload.", requestId, {
        validation: parsed.error.flatten(),
      }),
    };
  }
  return { ok: true, data: parsed.data };
}

export async function recordAuditEvent(params: {
  readonly actorUserId: string;
  readonly organizationId?: string | null;
  readonly eventType: string;
  readonly targetType: string;
  readonly targetId?: string | null;
  readonly requestId: string;
  readonly metadata?: Record<string, string | number | boolean | null>;
}): Promise<void> {
  const admin = createOrbitAdminClient();
  if (!admin) {
    console.error("Orbit audit write skipped: admin client unavailable.");
    return;
  }
  const { error } = await admin.from("audit_logs").insert({
    actor_user_id: params.actorUserId,
    organization_id: params.organizationId ?? null,
    event_type: params.eventType,
    target_type: params.targetType,
    target_id: params.targetId ?? null,
    request_id: params.requestId,
    metadata: params.metadata ?? {},
  });
  if (error) {
    console.error("Orbit audit write failed.");
  }
}

export function handleUnexpectedError(err: unknown, requestId: string): NextResponse {
  if (err instanceof OrbitAuthError) {
    return jsonError(err.code, err.message, requestId, err.details);
  }
  return jsonError(
    "INTERNAL_ERROR",
    "An unexpected server error occurred. Reference the requestId when reporting.",
    requestId,
  );
}
