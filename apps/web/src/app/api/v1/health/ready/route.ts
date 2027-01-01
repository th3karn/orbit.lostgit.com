import { NextResponse } from "next/server";
import { ORBIT_BRAND } from "@orbit/config";
import { createOrbitAdminClient } from "@/lib/supabase/admin";
import { getPublicSupabaseEnv, getServerSupabaseEnv } from "@/lib/supabase/env";
import { getPublicGitHubStatus } from "@/server/github/config";
import { getTokenVaultConfig } from "@/server/github/credentials";

const SCHEMA_TARGET = "0014_security_hardening_and_rls_fixes";
const PROBE_TIMEOUT_MS = 3_000;

type DatabaseStatus = "not_configured" | "reachable" | "unreachable";
type SchemaStatus = "not_configured" | "unverified" | "verified" | "missing_or_incomplete";

async function probeDatabaseAndSchema(): Promise<{
  databaseStatus: DatabaseStatus;
  schemaStatus: SchemaStatus;
}> {
  const serverEnv = getServerSupabaseEnv();
  if (
    serverEnv.state !== "CLOUD_CONFIGURED" ||
    !serverEnv.supabaseUrl ||
    !serverEnv.publishableKey
  ) {
    return { databaseStatus: "not_configured", schemaStatus: "not_configured" };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);

  try {
    // Lightweight read-only REST ping (no mutations, no secret leakage).
    // New `sb_publishable_*` keys are NOT JWTs and must only be sent in `apikey`.
    const restHeaders: Record<string, string> = {
      apikey: serverEnv.publishableKey,
    };
    if (serverEnv.publishableKey.startsWith("eyJ")) {
      restHeaders["Authorization"] = `Bearer ${serverEnv.publishableKey}`;
    }
    const restResp = await fetch(`${serverEnv.supabaseUrl}/rest/v1/profiles?select=id&limit=0`, {
      method: "GET",
      headers: restHeaders,
      signal: controller.signal,
      cache: "no-store",
    });

    // Any HTTP response from PostgREST means the database endpoint is reachable.
    // 404/PGRST205 means the profiles table from migration 0002 is missing.
    const profilesPresent =
      restResp.status === 200 || restResp.status === 401 || restResp.status === 403;
    if (restResp.status === 404) {
      return { databaseStatus: "reachable", schemaStatus: "missing_or_incomplete" };
    }
    if (!profilesPresent && restResp.status >= 500) {
      return { databaseStatus: "unreachable", schemaStatus: "unverified" };
    }

    // Without server-only admin credentials we cannot safely probe privileged 0013/0014 RPCs.
    const admin = createOrbitAdminClient();
    if (!admin) {
      return { databaseStatus: "reachable", schemaStatus: "unverified" };
    }

    // Read-only probe against non-mutating 0013 RPC (returns null for unknown hash) to verify schema >= 0013.
    const { error: rpcErr } = await admin.rpc("orbit_github_find_state", {
      p_state_hash: "0".repeat(64),
      p_user_id: "00000000-0000-0000-0000-000000000000",
      p_install: false,
    });
    if (rpcErr) {
      const code = rpcErr.code ?? "";
      if (code === "PGRST202" || code === "42883") {
        return { databaseStatus: "reachable", schemaStatus: "missing_or_incomplete" };
      }
      return { databaseStatus: "reachable", schemaStatus: "unverified" };
    }

    // Verify public.orbit_revoke_personal_access_token (introduced in 0014) exists without modifying data.
    const { error: patRpcErr } = await admin.rpc("orbit_revoke_personal_access_token", {
      p_user_id: "00000000-0000-0000-0000-000000000000",
      p_token_id: "00000000-0000-0000-0000-000000000000",
    });
    if (patRpcErr) {
      const code = patRpcErr.code ?? "";
      if (code === "PGRST202" || code === "42883") {
        return { databaseStatus: "reachable", schemaStatus: "missing_or_incomplete" };
      }
      return { databaseStatus: "reachable", schemaStatus: "unverified" };
    }

    return { databaseStatus: "reachable", schemaStatus: "verified" };
  } catch {
    return { databaseStatus: "unreachable", schemaStatus: "unverified" };
  } finally {
    clearTimeout(timer);
  }
}

export async function GET() {
  const publicEnv = getPublicSupabaseEnv();
  const serverEnv = getServerSupabaseEnv();
  const ghStatus = getPublicGitHubStatus();
  const vaultConfig = await getTokenVaultConfig();
  const authConfigured = publicEnv.state === "CLOUD_CONFIGURED";
  const storageConfigured = Boolean(
    process.env.ORBIT_OBJECT_STORAGE_DIR?.trim() ||
    (process.env.ORBIT_OBJECT_STORAGE_ENDPOINT?.trim() &&
      process.env.ORBIT_OBJECT_STORAGE_BUCKET?.trim()),
  );
  const mode = process.env.ORBIT_SELFHOST_MODE === "single-server" ? "single-server" : "local-dev";
  const localOnly = process.env.ORBIT_LOCAL_ONLY?.trim().toLowerCase() === "true";
  const publicRegistrationEnabled = process.env.ORBIT_PUBLIC_REGISTRATION_ENABLED === "true";
  const untrustedExecutionEnabled = process.env.ORBIT_UNTRUSTED_EXECUTION_ENABLED === "true";
  const commitSha =
    process.env.ORBIT_COMMIT_SHA?.trim() ||
    process.env.CF_PAGES_COMMIT_SHA?.trim() ||
    process.env.GITHUB_SHA?.trim() ||
    null;

  const { databaseStatus, schemaStatus } = await probeDatabaseAndSchema();
  const overallReady =
    authConfigured && databaseStatus === "reachable" && schemaStatus === "verified";

  // Return strictly redacted diagnostics — NEVER return secret values, keys, tokens, or filesystem paths.
  return NextResponse.json(
    {
      status: overallReady ? "ready" : "degraded",
      service: "orbit-web",
      version: ORBIT_BRAND.version,
      schemaTarget: SCHEMA_TARGET,
      mode,
      process: "ok",
      deployment: {
        worker: "orbit-lostgit-com",
        commitSha: commitSha ? commitSha.slice(0, 12) : null,
      },
      environment: {
        siteUrlConfigured: Boolean(process.env.NEXT_PUBLIC_SITE_URL?.trim()),
        siteUrl: publicEnv.siteUrl,
        localOnly,
        cloudState: publicEnv.state,
        supabasePublicConfigured: authConfigured,
        supabaseAdminConfigured: serverEnv.adminConfigured,
      },
      database: {
        status: databaseStatus,
      },
      schema: {
        target: SCHEMA_TARGET,
        status: schemaStatus,
      },
      github: {
        state: ghStatus.state,
        apiVersion: ghStatus.apiVersion,
        appSlug: ghStatus.appSlug,
        missingCount: ghStatus.missing.length,
        missing: ghStatus.missing,
        issueCount: ghStatus.issues.length,
        privateKeyConfigured: !ghStatus.missing.includes("GITHUB_APP_PRIVATE_KEY"),
        tokenVaultState: vaultConfig.state,
        tokenVaultConfigured: vaultConfig.state === "CONFIGURED",
      },
      storage: {
        status: storageConfigured ? "configured" : "not_configured",
      },
      checks: {
        auth: authConfigured ? "configured" : "not_configured",
        database: databaseStatus,
        schema: schemaStatus,
        github: ghStatus.state,
        storage: storageConfigured ? "configured" : "not_configured",
        publicRegistration: publicRegistrationEnabled ? "enabled" : "disabled",
        untrustedExecution: untrustedExecutionEnabled ? "enabled" : "disabled",
      },
      timestamp: new Date().toISOString(),
    },
    {
      status: 200,
      headers: { "cache-control": "no-store" },
    },
  );
}
