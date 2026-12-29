import { NextResponse } from "next/server";
import { getGitHubServerConfig } from "@/server/github/config";

/**
 * GitHub App User Authorization Callback (/github/callback).
 * Never trusts query parameters without validating single-use state nonce bound to the authenticated user.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const config = getGitHubServerConfig();

  if (config.state !== "CONFIGURED") {
    return NextResponse.redirect(new URL("/app/github/connect?status=not_configured", url.origin));
  }

  const state = url.searchParams.get("state");
  const code = url.searchParams.get("code");
  if (!state || !code) {
    return NextResponse.redirect(
      new URL("/app/github/connect?status=invalid_callback", url.origin),
    );
  }

  // Live state consumption + code exchange executes once Supabase migration 0007 is running.
  return NextResponse.redirect(new URL("/app/github/connect?status=requires_live_db", url.origin));
}
