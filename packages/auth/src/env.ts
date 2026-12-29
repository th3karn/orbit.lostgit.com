export const CLOUD_RUNTIME_STATES = [
  "LOCAL_ONLY",
  "CLOUD_NOT_CONFIGURED",
  "CLOUD_CONFIGURED",
  "CLOUD_UNAVAILABLE",
  "MISCONFIGURED",
] as const;

export type CloudRuntimeState = (typeof CLOUD_RUNTIME_STATES)[number];

export interface PublicSupabaseEnv {
  readonly state: CloudRuntimeState;
  readonly supabaseUrl: string | null;
  readonly publishableKey: string | null;
  readonly siteUrl: string;
  readonly issues: readonly string[];
  readonly usingLegacyAnonKey: boolean;
}

export interface ServerSupabaseEnv extends PublicSupabaseEnv {
  readonly adminConfigured: boolean;
  readonly secretKey: string | null;
  readonly usingLegacyServiceRoleKey: boolean;
}

function normalizeUrl(raw: string | undefined): string | null {
  const value = raw?.trim();
  if (!value) {
    return null;
  }
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

export function resolvePublicSupabaseEnv(
  env: Readonly<Record<string, string | undefined>>,
): PublicSupabaseEnv {
  const rawSiteUrl = env["NEXT_PUBLIC_SITE_URL"]?.trim();
  const siteUrl = normalizeUrl(rawSiteUrl) ?? "http://localhost:3000";
  const rawUrl = env["NEXT_PUBLIC_SUPABASE_URL"]?.trim() ?? "";
  const publishableRaw = env["NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"]?.trim() ?? "";
  const legacyAnonRaw = env["NEXT_PUBLIC_SUPABASE_ANON_KEY"]?.trim() ?? "";
  const localOnlyFlag = env["ORBIT_LOCAL_ONLY"]?.trim().toLowerCase() === "true";

  if (localOnlyFlag) {
    return {
      state: "LOCAL_ONLY",
      supabaseUrl: null,
      publishableKey: null,
      siteUrl,
      issues: [],
      usingLegacyAnonKey: false,
    };
  }

  const key = publishableRaw || legacyAnonRaw;
  const usingLegacyAnonKey = !publishableRaw && Boolean(legacyAnonRaw);
  const issues: string[] = [];

  if (!rawUrl && !key) {
    return {
      state: "CLOUD_NOT_CONFIGURED",
      supabaseUrl: null,
      publishableKey: null,
      siteUrl,
      issues: [
        "Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY to enable Orbit Cloud authentication.",
      ],
      usingLegacyAnonKey: false,
    };
  }

  const supabaseUrl = normalizeUrl(rawUrl);
  if (!supabaseUrl) {
    issues.push("NEXT_PUBLIC_SUPABASE_URL is missing or not a valid http(s) URL.");
  }
  if (!key) {
    issues.push(
      "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY (or legacy NEXT_PUBLIC_SUPABASE_ANON_KEY) is missing.",
    );
  }
  if (key.startsWith("sb_secret_") || key.toLowerCase().includes("service_role")) {
    issues.push("Refusing to expose a secret/service-role key in a NEXT_PUBLIC_* client variable.");
  }

  if (issues.length > 0) {
    return {
      state: "MISCONFIGURED",
      supabaseUrl: null,
      publishableKey: null,
      siteUrl,
      issues,
      usingLegacyAnonKey,
    };
  }

  return {
    state: "CLOUD_CONFIGURED",
    supabaseUrl,
    publishableKey: key,
    siteUrl,
    issues: [],
    usingLegacyAnonKey,
  };
}

export function resolveServerSupabaseEnv(
  env: Readonly<Record<string, string | undefined>>,
): ServerSupabaseEnv {
  const pub = resolvePublicSupabaseEnv(env);
  const secretRaw = env["SUPABASE_SECRET_KEY"]?.trim() ?? "";
  const legacyServiceRaw = env["SUPABASE_SERVICE_ROLE_KEY"]?.trim() ?? "";
  const secretKey = secretRaw || legacyServiceRaw || null;
  const usingLegacyServiceRoleKey = !secretRaw && Boolean(legacyServiceRaw);

  const publicExposureIssues: string[] = [];
  if (env["NEXT_PUBLIC_SUPABASE_SECRET_KEY"]?.trim()) {
    publicExposureIssues.push(
      "NEXT_PUBLIC_SUPABASE_SECRET_KEY must never exist; use server-only SUPABASE_SECRET_KEY.",
    );
  }
  if (env["NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY"]?.trim()) {
    publicExposureIssues.push(
      "NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY must never exist; use server-only SUPABASE_SECRET_KEY.",
    );
  }

  if (publicExposureIssues.length > 0) {
    return {
      ...pub,
      state: "MISCONFIGURED",
      supabaseUrl: null,
      publishableKey: null,
      adminConfigured: false,
      secretKey: null,
      usingLegacyServiceRoleKey,
      issues: [...pub.issues, ...publicExposureIssues],
    };
  }

  return {
    ...pub,
    adminConfigured: pub.state === "CLOUD_CONFIGURED" && secretKey !== null,
    secretKey: pub.state === "CLOUD_CONFIGURED" ? secretKey : null,
    usingLegacyServiceRoleKey,
  };
}

export function describeCloudState(state: CloudRuntimeState): string {
  switch (state) {
    case "LOCAL_ONLY":
      return "Orbit is running in explicit local-only mode. All CLI and local storage tools work offline.";
    case "CLOUD_NOT_CONFIGURED":
      return "Orbit Cloud authentication is not configured in this environment. Local CLI and browser-local report inspection remain available.";
    case "CLOUD_CONFIGURED":
      return "Supabase cloud environment variables are configured.";
    case "CLOUD_UNAVAILABLE":
      return "Cloud backend is temporarily unreachable. Please try again later; local tooling is unaffected.";
    case "MISCONFIGURED":
      return "Supabase environment configuration is invalid. Check server logs and environment variables.";
  }
}
