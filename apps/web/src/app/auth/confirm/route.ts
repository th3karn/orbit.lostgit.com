import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { sanitizeRedirectPath } from "@orbit/auth";
import { createOrbitServerClient } from "@/lib/supabase/server";

const ALLOWED_TYPES = new Set<EmailOtpType>([
  "signup",
  "recovery",
  "email_change",
  "invite",
  "email",
]);

export async function GET(request: Request) {
  const url = new URL(request.url);
  const tokenHash = url.searchParams.get("token_hash");
  const rawType = url.searchParams.get("type") as EmailOtpType | null;
  const next = sanitizeRedirectPath(url.searchParams.get("next"), "/app");

  if (!tokenHash || !rawType || !ALLOWED_TYPES.has(rawType)) {
    return NextResponse.redirect(new URL("/auth/error?reason=invalid_confirmation", url.origin));
  }

  const supabase = await createOrbitServerClient();
  if (!supabase) {
    return NextResponse.redirect(new URL("/auth/error?reason=cloud_not_configured", url.origin));
  }

  const { error } = await supabase.auth.verifyOtp({
    token_hash: tokenHash,
    type: rawType,
  });
  if (error) {
    return NextResponse.redirect(new URL("/auth/error?reason=verification_failed", url.origin));
  }

  return NextResponse.redirect(new URL(next, url.origin));
}
