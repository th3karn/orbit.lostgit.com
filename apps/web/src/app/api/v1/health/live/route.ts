import { NextResponse } from "next/server";
import { ORBIT_BRAND } from "@orbit/config";

export async function GET() {
  return NextResponse.json(
    {
      status: "live",
      service: "orbit-web",
      version: ORBIT_BRAND.version,
      timestamp: new Date().toISOString(),
    },
    { status: 200 },
  );
}
