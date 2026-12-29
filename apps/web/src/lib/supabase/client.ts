"use client";

import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@orbit/database";
import { getPublicSupabaseEnv } from "./env";

let browserClient: SupabaseClient<Database> | null = null;

export function createOrbitBrowserClient(): SupabaseClient<Database> | null {
  const env = getPublicSupabaseEnv();
  if (env.state !== "CLOUD_CONFIGURED" || !env.supabaseUrl || !env.publishableKey) {
    return null;
  }
  if (!browserClient) {
    browserClient = createBrowserClient<Database>(env.supabaseUrl, env.publishableKey);
  }
  return browserClient;
}
