import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import type { Database } from "@orbit/database";
import { getPublicSupabaseEnv } from "./env";

export async function createOrbitServerClient(): Promise<SupabaseClient<Database> | null> {
  const env = getPublicSupabaseEnv();
  if (env.state !== "CLOUD_CONFIGURED" || !env.supabaseUrl || !env.publishableKey) {
    return null;
  }

  const cookieStore = await cookies();

  return createServerClient<Database>(env.supabaseUrl, env.publishableKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Server Components cannot mutate cookies directly; src/proxy.ts refreshes sessions.
        }
      },
    },
  });
}
