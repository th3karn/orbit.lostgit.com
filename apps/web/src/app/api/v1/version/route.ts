import { NextResponse } from "next/server";
import { ORBIT_BRAND } from "@orbit/config";

const SCHEMA_TARGET = "0014_security_hardening_and_rls_fixes";

export async function GET() {
  const commitSha =
    process.env.ORBIT_COMMIT_SHA?.trim() ||
    process.env.CF_PAGES_COMMIT_SHA?.trim() ||
    process.env.GITHUB_SHA?.trim() ||
    null;

  return NextResponse.json(
    {
      name: ORBIT_BRAND.name,
      organization: ORBIT_BRAND.organization,
      tagline: ORBIT_BRAND.tagline,
      domain: ORBIT_BRAND.domain,
      version: ORBIT_BRAND.version,
      apiVersion: "v1",
      phase: ORBIT_BRAND.phase,
      schemaTarget: SCHEMA_TARGET,
      deployment: {
        worker: "orbit-lostgit-com",
        commitSha: commitSha ? commitSha.slice(0, 12) : null,
      },
    },
    { status: 200, headers: { "cache-control": "no-store" } },
  );
}
