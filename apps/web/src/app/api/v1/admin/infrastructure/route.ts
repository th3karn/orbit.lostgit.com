import { ORBIT_BRAND } from "@orbit/config";
import { jsonError, jsonOk, requireAuthenticatedContext } from "@/server/api-context";

/**
 * Instance-operator-only infrastructure overview endpoint.
 * Explicitly distinguishes an instance operator (orbit_private.instance_operators)
 * from an organization owner. Never exposes credentials, source files, private paths,
 * or signed URLs.
 */
export async function GET(request: Request) {
  const auth = await requireAuthenticatedContext(request);
  if (!auth.ok) {
    return auth.response;
  }

  const { supabase, requestId } = auth.ctx;

  // Enforce server-side instance-operator check using auth.uid() (cannot probe other users).
  // Ordinary users and tenant/organization owners are denied with 403 FORBIDDEN.
  const { data: isOperator, error: opErr } = await supabase.rpc("am_i_instance_operator" as never);

  if (opErr || isOperator !== true) {
    return jsonError(
      "FORBIDDEN",
      "Instance operator privileges are required to view infrastructure diagnostics. Organization ownership does not grant host-level access.",
      requestId,
    );
  }

  return jsonOk(
    {
      release: ORBIT_BRAND.version,
      schemaVersion: "0011_self_host_and_operations",
      mode: process.env.ORBIT_SELFHOST_MODE === "single-server" ? "single-server" : "local-dev",
      capabilities: {
        publicRegistrationEnabled: process.env.ORBIT_PUBLIC_REGISTRATION_ENABLED === "true",
        untrustedExecutionEnabled: process.env.ORBIT_UNTRUSTED_EXECUTION_ENABLED === "true",
        browserShellAllowed: false,
      },
      services: [
        { name: "orbit-web", readiness: "ready", version: ORBIT_BRAND.version },
        { name: "orbit-proxy", readiness: "unknown", version: null },
        { name: "orbit-workspace-agent", readiness: "unknown", version: null },
        { name: "orbit-build-worker", readiness: "unknown", version: null },
      ],
      queue: {
        pendingBuilds: null,
        oldestJobAgeSeconds: null,
      },
      cache: {
        hitRatePercent: null,
        usedBytes: null,
        budgetBytes: null,
      },
      backups: {
        lastBackupAgeSeconds: null,
        lastVerifiedRestoreAt: null,
      },
      storageClasses: [],
      warnings: [
        "Restore, upgrade, and secret rotation are restricted to the operator CLI (pnpm selfhost:*).",
      ],
      collectedAt: new Date().toISOString(),
    },
    requestId,
  );
}
