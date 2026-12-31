import type { CloudRuntimeState } from "@orbit/auth";
import { toProfileDTO, type ProfileDTO } from "@orbit/database";
import type { BrowserSupabasePublicConfig } from "./client";
import { getPublicSupabaseEnv } from "./env";
import { createOrbitServerClient } from "./server";

export interface DashboardSessionUser {
  readonly id: string;
  readonly email: string | null;
  readonly displayName: string;
  readonly username: string | null;
  readonly accountStatus: ProfileDTO["accountStatus"];
}

export interface ServerSessionSnapshot {
  readonly cloudState: CloudRuntimeState;
  readonly publicConfig: BrowserSupabasePublicConfig | null;
  readonly user: {
    readonly id: string;
    readonly email: string | null;
  } | null;
  readonly profile: ProfileDTO | null;
}

export async function getServerSessionSnapshot(): Promise<ServerSessionSnapshot> {
  const env = getPublicSupabaseEnv();
  const publicConfig =
    env.state === "CLOUD_CONFIGURED" && env.supabaseUrl && env.publishableKey
      ? { supabaseUrl: env.supabaseUrl, publishableKey: env.publishableKey }
      : null;

  if (!publicConfig) {
    return {
      cloudState: env.state,
      publicConfig: null,
      user: null,
      profile: null,
    };
  }

  const supabase = await createOrbitServerClient();
  if (!supabase) {
    return {
      cloudState: env.state,
      publicConfig,
      user: null,
      profile: null,
    };
  }

  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) {
    return {
      cloudState: env.state,
      publicConfig,
      user: null,
      profile: null,
    };
  }

  const authUser = userData.user;
  const fallbackName =
    typeof authUser.user_metadata?.display_name === "string" &&
    authUser.user_metadata.display_name.trim()
      ? authUser.user_metadata.display_name.trim().slice(0, 80)
      : (authUser.email?.split("@")[0]?.slice(0, 80) ?? "Orbit Developer");

  let profile: ProfileDTO | null = null;
  const { data: profileRow, error: profileError } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", authUser.id)
    .maybeSingle();

  if (!profileError && profileRow) {
    profile = toProfileDTO(profileRow);
  } else if (!profileError && !profileRow) {
    const { data: created } = await supabase
      .from("profiles")
      .upsert({ id: authUser.id, display_name: fallbackName }, { onConflict: "id" })
      .select("*")
      .maybeSingle();
    if (created) {
      profile = toProfileDTO(created);
    }
  }

  return {
    cloudState: env.state,
    publicConfig,
    user: {
      id: authUser.id,
      email: authUser.email ?? null,
    },
    profile,
  };
}

export function toDashboardSessionUser(
  snapshot: ServerSessionSnapshot,
): DashboardSessionUser | null {
  if (!snapshot.user) return null;
  const fallbackName = snapshot.user.email?.split("@")[0] ?? "Orbit Developer";
  return {
    id: snapshot.user.id,
    email: snapshot.user.email,
    displayName: snapshot.profile?.displayName ?? fallbackName,
    username: snapshot.profile?.username ?? null,
    accountStatus: snapshot.profile?.accountStatus ?? "ACTIVE",
  };
}

export function getInitials(label: string): string {
  const parts = label
    .trim()
    .split(/[\s._-]+/)
    .filter(Boolean);
  if (parts.length === 0) return "OD";
  if (parts.length === 1) return (parts[0] ?? "OD").slice(0, 2).toUpperCase();
  return `${parts[0]?.[0] ?? ""}${parts[1]?.[0] ?? ""}`.toUpperCase();
}
