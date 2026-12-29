import { pathToFileURL } from "node:url";
import {
  MAX_REALTIME_PAYLOAD_BYTES,
  RealtimeEnvelopeSchema,
  validateRealtimeOrigin,
  type RealtimeEnvelope,
} from "@orbit/studio-contracts";

export function verifyRealtimeFrame(params: {
  readonly raw: string;
  readonly requestOrigin: string | null | undefined;
  readonly allowedOrigins: readonly string[];
  readonly expectedWorkspaceId: string;
  readonly expectedRuntimeGeneration: number;
}):
  | { readonly ok: true; readonly envelope: RealtimeEnvelope }
  | { readonly ok: false; readonly reason: string } {
  if (
    !validateRealtimeOrigin({
      requestOrigin: params.requestOrigin,
      allowedOrigins: params.allowedOrigins,
    })
  ) {
    return { ok: false, reason: "WebSocket origin rejected." };
  }
  if (Buffer.byteLength(params.raw, "utf8") > MAX_REALTIME_PAYLOAD_BYTES) {
    return { ok: false, reason: "Realtime payload exceeds 256 KiB limit." };
  }
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(params.raw);
  } catch {
    return { ok: false, reason: "Invalid JSON envelope." };
  }
  const res = RealtimeEnvelopeSchema.safeParse(parsedJson);
  if (!res.success) {
    return { ok: false, reason: "Envelope schema validation failed." };
  }
  if (
    res.data.workspaceId !== params.expectedWorkspaceId ||
    res.data.runtimeGeneration !== params.expectedRuntimeGeneration
  ) {
    return {
      ok: false,
      reason: "Workspace or runtime generation mismatch; stale session rejected.",
    };
  }
  return { ok: true, envelope: res.data };
}

export function runRealtimeGatewayPreflight(): void {
  process.stdout.write(
    `Orbit Realtime Gateway Preflight\n` +
      `  Protocol        : 1.0.0 (bounded 256 KiB frames, origin-validated)\n` +
      `  Status          : NOT_CONFIGURED (requires isolated Phase 10 runtime + Supabase session verification)\n` +
      `  Public Terminal : DISABLED\n`,
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runRealtimeGatewayPreflight();
}
