import { NextResponse } from "next/server";
import { ORBIT_BRAND } from "@orbit/config";
import { getPublicSupabaseEnv } from "@/lib/supabase/env";

export async function GET() {
  const env = getPublicSupabaseEnv();
  const authReady = env.state === "CLOUD_CONFIGURED";
  const storageConfigured = Boolean(
    process.env.ORBIT_OBJECT_STORAGE_DIR?.trim() ||
    (process.env.ORBIT_OBJECT_STORAGE_ENDPOINT?.trim() &&
      process.env.ORBIT_OBJECT_STORAGE_BUCKET?.trim()),
  );
  const mode = process.env.ORBIT_SELFHOST_MODE === "single-server" ? "single-server" : "local-dev";
  const publicRegistrationEnabled = process.env.ORBIT_PUBLIC_REGISTRATION_ENABLED === "true";
  const untrustedExecutionEnabled = process.env.ORBIT_UNTRUSTED_EXECUTION_ENABLED === "true";

  // Return minimal readiness without exposing private filesystem paths, credentials, or signed URLs.
  return NextResponse.json(
    {
      status: authReady ? "ready" : "degraded",
      service: "orbit-web",
      version: ORBIT_BRAND.version,
      schemaTarget: "0011_self_host_and_operations",
      mode,
      checks: {
        auth: authReady ? "ready" : "not_configured",
        storage: storageConfigured ? "configured" : "not_configured",
        publicRegistration: publicRegistrationEnabled ? "enabled" : "disabled",
        untrustedExecution: untrustedExecutionEnabled ? "enabled" : "disabled",
      },
      timestamp: new Date().toISOString(),
    },
    { status: 200 },
  );
}
