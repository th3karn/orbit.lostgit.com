import { NextResponse } from "next/server";
import { getGitHubServerConfig } from "@/server/github/config";

/**
 * GitHub App Installation Setup URL (/github/setup).
 * SECURITY: NEVER trust `installation_id` query parameters alone as proof of ownership.
 * Independent verification against the authenticated GitHub user and single-use authorization state is mandatory.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const config = getGitHubServerConfig();

  if (config.state !== "CONFIGURED") {
    return NextResponse.redirect(
      new URL("/app/github/installations?status=not_configured", url.origin),
    );
  }

  const state = url.searchParams.get("state");
  const setupAction = url.searchParams.get("setup_action");
  if (!state) {
    return NextResponse.redirect(
      new URL(
        "/app/github/installations?status=state_required_cannot_trust_installation_id",
        url.origin,
      ),
    );
  }

  const next = new URL("/app/github/installations", url.origin);
  next.searchParams.set(
    "status",
    setupAction === "request" ? "approval_pending" : "verification_required",
  );
  return NextResponse.redirect(next);
}
