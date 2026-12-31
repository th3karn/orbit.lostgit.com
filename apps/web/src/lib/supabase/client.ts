"use client";

import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@orbit/database";
import { getPublicSupabaseEnv } from "./env";

export interface BrowserSupabasePublicConfig {
  readonly supabaseUrl: string;
  readonly publishableKey: string;
}

let browserClient: SupabaseClient<Database> | null = null;
let cachedKey: string | null = null;

/**
 * Creates a singleton browser Supabase client using strictly public credentials.
 * Accepts Server-Component-provided runtime public config so Cloudflare Workers /
 * vinext deployments work even when Vite does not inline `process.env.NEXT_PUBLIC_*`.
 */
export function createOrbitBrowserClient(
  overrideConfig?: BrowserSupabasePublicConfig | null,
): SupabaseClient<Database> | null {
  const env = overrideConfig ? null : getPublicSupabaseEnv();
  const supabaseUrl = overrideConfig?.supabaseUrl?.trim() || env?.supabaseUrl || null;
  const publishableKey = overrideConfig?.publishableKey?.trim() || env?.publishableKey || null;

  if ((!overrideConfig && env?.state !== "CLOUD_CONFIGURED") || !supabaseUrl || !publishableKey) {
    return null;
  }

  const nextKey = `${supabaseUrl}|${publishableKey}`;
  if (!browserClient || cachedKey !== nextKey) {
    browserClient = createBrowserClient<Database>(supabaseUrl, publishableKey);
    cachedKey = nextKey;
  }
  return browserClient;
}
