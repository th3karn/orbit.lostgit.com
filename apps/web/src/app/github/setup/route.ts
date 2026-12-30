import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getGitHubServerConfig } from "@/server/github/config";
import { createOrbitAdminClient } from "@/lib/supabase/admin";
import { createOrbitServerClient } from "@/lib/supabase/server";

/**
 * GitHub App Installation Setup URL (/github/setup).
 * SECURITY: NEVER trust `installation_id` query parameters alone as proof of ownership.
 * Validates single-use state nonce AND requires authenticated session verification.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const config = getGitHubServerConfig();

  const clearCookieRedirect = (targetPath: string) => {
    const resp = NextResponse.redirect(new URL(targetPath, url.origin));
    resp.cookies.delete("orbit_gh_oauth_state");
    resp.headers.set("cache-control", "no-store");
    return resp;
  };

  if (config.state !== "CONFIGURED") {
    return clearCookieRedirect("/app/github/installations?status=not_configured");
  }

  const rawState = url.searchParams.get("state");
  const setupAction = url.searchParams.get("setup_action");
  if (!rawState) {
    return clearCookieRedirect(
      "/app/github/installations?status=state_required_cannot_trust_installation_id",
    );
  }

  const supabase = await createOrbitServerClient();
  const admin = createOrbitAdminClient();
  if (!supabase || !admin) {
    return clearCookieRedirect("/app/github/installations?status=persistence_unavailable");
  }

  const { data: userData, error: userErr } = await supabase.auth.getUser();
  if (userErr || !userData.user) {
    return clearCookieRedirect("/login?next=/app/github/installations");
  }

  const { hashStateNonce, validateAndConsumeOAuthState } = await import("@orbit/github/server");
  const cookieStore = await cookies();
  const cookieHash = cookieStore.get("orbit_gh_oauth_state")?.value;
  if (!cookieHash || cookieHash !== hashStateNonce(rawState)) {
    return clearCookieRedirect("/app/github/installations?status=invalid_state");
  }

  const validation = await validateAndConsumeOAuthState({
    rawState,
    expectedUserId: userData.user.id,
    store: {
      async findByHash(stateHash) {
        const { data } = await admin
          .schema("orbit_private" as never)
          .from("github_authorization_states" as never)
          .select("state_hash,user_id,operation,organization_id,return_to,expires_at,consumed_at")
          .eq("state_hash", stateHash)
          .maybeSingle();
        if (!data) return null;
        const row = data as Record<string, unknown>;
        return {
          stateHash: String(row["state_hash"]),
          userId: String(row["user_id"]),
          operation: row["operation"] as "connect_account" | "install_app" | "reauthorize",
          organizationId: (row["organization_id"] as string | null) ?? null,
          returnTo: String(row["return_to"] ?? "/app/github/installations"),
          expiresAtIso: String(row["expires_at"]),
          consumedAtIso: (row["consumed_at"] as string | null) ?? null,
        };
      },
      async consumeAtomically(stateHash, consumedAtIso) {
        const { data, error } = await admin
          .schema("orbit_private" as never)
          .from("github_authorization_states" as never)
          .update({ consumed_at: consumedAtIso } as never)
          .eq("state_hash", stateHash)
          .is("consumed_at", null)
          .select("id");
        return !error && Array.isArray(data) && data.length === 1;
      },
    },
  });

  if (!validation.ok) {
    return clearCookieRedirect(`/app/github/installations?status=${validation.code.toLowerCase()}`);
  }

  const next = new URL("/app/github/installations", url.origin);
  next.searchParams.set(
    "status",
    setupAction === "request" ? "approval_pending" : "verification_required",
  );
  return clearCookieRedirect(`${next.pathname}${next.search}`);
}
