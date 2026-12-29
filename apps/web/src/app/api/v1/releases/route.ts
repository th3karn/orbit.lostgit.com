import { NextResponse } from "next/server";
import { PUBLIC_RELEASES } from "@/config/releases";

export async function GET() {
  return NextResponse.json(
    {
      apiVersion: "v1",
      latest: null,
      releases: PUBLIC_RELEASES,
      availability: "source-only",
      note: "No signed public desktop installers have been published yet. Build or run Orbit from source via pnpm.",
    },
    { status: 200 },
  );
}
