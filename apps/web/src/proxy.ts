import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { Database } from "@orbit/database";
import { getPublicSupabaseEnv } from "./lib/supabase/env";

const RESPONSE_SECURITY_HEADERS: ReadonlyArray<readonly [string, string]> = [
  ["X-Content-Type-Options", "nosniff"],
  ["Referrer-Policy", "strict-origin-when-cross-origin"],
  ["X-Frame-Options", "DENY"],
  ["Permissions-Policy", "camera=(), microphone=(), geolocation=()"],
  ["Strict-Transport-Security", "max-age=31536000"],
  [
    "Content-Security-Policy-Report-Only",
    "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; font-src 'self' data:; connect-src 'self' https://*.supabase.co wss://*.supabase.co https://api.github.com; frame-ancestors 'none'; base-uri 'self'; form-action 'self' https://github.com",
  ],
];

function applySecurityHeaders(response: NextResponse): NextResponse {
  for (const [key, value] of RESPONSE_SECURITY_HEADERS) {
    if (!response.headers.has(key)) {
      response.headers.set(key, value);
    }
  }
  return response;
}

/**
 * Next.js 16 request proxy for Supabase SSR session cookie refresh and baseline security headers.
 * When cloud credentials are absent (LOCAL_ONLY / CLOUD_NOT_CONFIGURED), requests pass
 * through untouched so marketing, docs, and browser-local storage tools work offline.
 */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  const env = getPublicSupabaseEnv();
  if (env.state !== "CLOUD_CONFIGURED" || !env.supabaseUrl || !env.publishableKey) {
    return applySecurityHeaders(response);
  }

  const supabase = createServerClient<Database>(env.supabaseUrl, env.publishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
      },
    },
  });

  // Authoritatively validates/refreshes session claims without trusting raw cookie contents.
  await supabase.auth.getUser().catch(() => undefined);

  return applySecurityHeaders(response);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|txt|xml)$).*)",
  ],
};
