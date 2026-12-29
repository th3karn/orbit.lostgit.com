import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@orbit/database";
import { getServerSupabaseEnv } from "./env";

/**
 * Privileged server-only Supabase client (bypasses RLS).
 * Use ONLY for tightly scoped administrative tasks after explicit authorization checks
 * (for example: writing append-only audit logs or preparing user-owned export archives).
 */
export function createOrbitAdminClient(): SupabaseClient<Database> | null {
  if (typeof window !== "undefined") {
    throw new Error("createOrbitAdminClient() is strictly forbidden in browser contexts.");
  }
  const env = getServerSupabaseEnv();
  if (
    env.state !== "CLOUD_CONFIGURED" ||
    !env.adminConfigured ||
    !env.supabaseUrl ||
    !env.secretKey
  ) {
    return null;
  }

  return createClient<Database>(env.supabaseUrl, env.secretKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
