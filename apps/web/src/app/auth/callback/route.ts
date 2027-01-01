import { NextResponse } from "next/server";
import { sanitizeRedirectPath } from "@orbit/auth";
import { classifyOAuthError } from "@/lib/auth/oauth-errors";
import { createOrbitServerClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const next = sanitizeRedirectPath(url.searchParams.get("next"), "/app");

  const error = url.searchParams.get("error");
  const errorCode = url.searchParams.get("error_code");
  const errorDescription = url.searchParams.get("error_description");
  if (error || errorCode || errorDescription) {
    const reason = classifyOAuthError({ error, errorCode, errorDescription });
    return NextResponse.redirect(
      new URL(`/auth/error?reason=${encodeURIComponent(reason)}`, url.origin),
    );
  }

  const code = url.searchParams.get("code");
  if (!code) {
    // Note: Supabase may put OAuth failures in the URL #hash fragment (not sent to server).
    // Redirecting to /auth/error?reason=missing_code allows AuthErrorBanner to inspect and
    // sanitize the browser fragment client-side.
    return NextResponse.redirect(new URL("/auth/error?reason=missing_code", url.origin));
  }

  const supabase = await createOrbitServerClient();
  if (!supabase) {
    return NextResponse.redirect(new URL("/auth/error?reason=cloud_not_configured", url.origin));
  }

  const { error: exchangeErr } = await supabase.auth.exchangeCodeForSession(code);
  if (exchangeErr) {
    const reason = classifyOAuthError({
      error: "server_error",
      errorCode: "code" in exchangeErr ? String(exchangeErr.code ?? "") : null,
      errorDescription: exchangeErr.message,
    });
    return NextResponse.redirect(
      new URL(`/auth/error?reason=${encodeURIComponent(reason)}`, url.origin),
    );
  }

  return NextResponse.redirect(new URL(next, url.origin));
}
