import { NextResponse } from "next/server";
import { ORBIT_BRAND } from "@orbit/config";

export async function GET() {
  return NextResponse.json(
    {
      name: ORBIT_BRAND.name,
      organization: ORBIT_BRAND.organization,
      tagline: ORBIT_BRAND.tagline,
      domain: ORBIT_BRAND.domain,
      version: ORBIT_BRAND.version,
      apiVersion: "v1",
      phase: ORBIT_BRAND.phase,
    },
    { status: 200 },
  );
}
