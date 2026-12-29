import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { Database } from "@orbit/database";
import { getPublicSupabaseEnv } from "./lib/supabase/env";

/**
 * Next.js 16 request proxy for Supabase SSR session cookie refresh.
 * When cloud credentials are absent (LOCAL_ONLY / CLOUD_NOT_CONFIGURED), requests pass
 * through untouched so marketing, docs, and browser-local storage tools work offline.
 */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  const env = getPublicSupabaseEnv();
  if (env.state !== "CLOUD_CONFIGURED" || !env.supabaseUrl || !env.publishableKey) {
    return response;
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

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|txt|xml)$).*)",
  ],
};
