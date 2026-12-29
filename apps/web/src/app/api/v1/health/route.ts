import { NextResponse } from "next/server";
import { ORBIT_BRAND } from "@orbit/config";
import { getPublicSupabaseEnv } from "@/lib/supabase/env";

export async function GET() {
  const env = getPublicSupabaseEnv();
  const authEnabled = env.state === "CLOUD_CONFIGURED";

  return NextResponse.json(
    {
      status: "ok",
      service: "orbit-web",
      organization: ORBIT_BRAND.organization,
      version: ORBIT_BRAND.version,
      phase: ORBIT_BRAND.phase,
      timestamp: new Date().toISOString(),
      capabilities: {
        localCliAvailable: true,
        cloudWorkspacesEnabled: false,
        authEnabled,
        cloudState: env.state,
      },
    },
    { status: 200 },
  );
}
