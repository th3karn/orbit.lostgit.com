import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { createRequestId, recordAuditEvent } from "@/server/api-context";
import { getGitHubServerConfig } from "@/server/github/config";
import { getValidGitHubUserAccessToken } from "@/server/github/credentials";
import {
  enqueueInstallationSyncJob,
  syncInstallationRepositoriesForUser,
  type GitHubSyncResult,
} from "@/server/github/sync-service";
import { createOrbitAdminClient } from "@/lib/supabase/admin";
import { createOrbitServerClient } from "@/lib/supabase/server";

/**
 * GitHub App Installation Setup URL (/github/setup).
 * SECURITY:
 * - NEVER trusts `installation_id` or `setup_action` query parameters alone.
 * - Validates single-use state nonce bound to user, cookie, AND browser session.
 * - Verifies ownership server-side via paginated GET /user/installations using decrypted user token.
 * - Enforces Orbit organization OWNER/ADMIN role before binding an organization installation.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const requestId = createRequestId(request);
  const config = getGitHubServerConfig();

  const clearCookieRedirect = (targetPath: string) => {
    const resp = NextResponse.redirect(new URL(targetPath, url.origin));
    resp.cookies.delete("orbit_gh_oauth_state");
    resp.cookies.delete("orbit_gh_oauth_session");
    resp.headers.set("cache-control", "no-store");
    return resp;
  };

  if (config.state !== "CONFIGURED" || !config.clientId || !config.clientSecret) {
    return clearCookieRedirect("/app/github/installations?status=not_configured");
  }

  const rawState = url.searchParams.get("state");
  const setupAction = url.searchParams.get("setup_action");
  if (!rawState) {
    return clearCookieRedirect(
      "/app/github/installations?status=state_required_cannot_trust_installation_id",
    );
  }

  const supabase = await createOrbitServerClient();
  const admin = createOrbitAdminClient();
  if (!supabase || !admin) {
    return clearCookieRedirect("/app/github/installations?status=persistence_unavailable");
  }

  const { data: userData, error: userErr } = await supabase.auth.getUser();
  if (userErr || !userData.user) {
    return clearCookieRedirect("/login?next=/app/github/installations");
  }

  const { hashStateNonce, validateAndConsumeOAuthState, verifyUserOwnsInstallation } =
    await import("@orbit/github/server");
  const cookieStore = await cookies();
  const cookieHash = cookieStore.get("orbit_gh_oauth_state")?.value;
  const sessionCookie = cookieStore.get("orbit_gh_oauth_session")?.value;
  if (!cookieHash || !sessionCookie || cookieHash !== hashStateNonce(rawState)) {
    return clearCookieRedirect("/app/github/installations?status=invalid_state");
  }

  const rpcClient = admin as unknown as {
    rpc(
      fn: string,
      args: Record<string, unknown>,
    ): Promise<{ data: unknown; error: { code?: string; message?: string } | null }>;
  };

  const validation = await validateAndConsumeOAuthState({
    rawState,
    expectedUserId: userData.user.id,
    expectedSessionId: sessionCookie,
    store: {
      async findByHash(stateHash) {
        const { data, error } = await rpcClient.rpc("orbit_github_find_state_v2", {
          p_state_hash: stateHash,
          p_user_id: userData.user.id,
          p_session_id: sessionCookie,
          p_install: true,
        });
        if (error || !data) return null;
        const row = data as Record<string, unknown>;
        return {
          stateHash: String(row["state_hash"]),
          userId: String(row["user_id"]),
          sessionId: typeof row["session_id"] === "string" ? row["session_id"] : null,
          operation: row["operation"] as "connect_account" | "install_app" | "reauthorize",
          organizationId: (row["organization_id"] as string | null) ?? null,
          returnTo: String(row["return_to"] ?? "/app/github/installations"),
          expiresAtIso: String(row["expires_at"]),
          consumedAtIso: (row["consumed_at"] as string | null) ?? null,
        };
      },
      async consumeAtomically(stateHash, consumedAtIso) {
        const { data, error } = await rpcClient.rpc("orbit_github_consume_state_v2", {
          p_state_hash: stateHash,
          p_user_id: userData.user.id,
          p_session_id: sessionCookie,
          p_install: true,
          p_consumed_at: consumedAtIso,
        });
        return !error && data === true;
      },
    },
  });

  if (!validation.ok) {
    return clearCookieRedirect(`/app/github/installations?status=${validation.code.toLowerCase()}`);
  }

  if (setupAction === "request") {
    return clearCookieRedirect("/app/github/installations?status=approval_pending");
  }

  const rawInstallationId = url.searchParams.get("installation_id")?.trim() ?? null;
  if (!rawInstallationId || !/^\d{1,20}$/.test(rawInstallationId)) {
    return clearCookieRedirect("/app/github/installations?status=invalid_installation_id");
  }
  const installationIdNum = Number(rawInstallationId);
  if (!Number.isSafeInteger(installationIdNum) || installationIdNum <= 0) {
    return clearCookieRedirect("/app/github/installations?status=invalid_installation_id");
  }

  // Enforce Orbit organization OWNER/ADMIN role if binding to an organization.
  if (validation.record.organizationId) {
    const { data: membership } = await supabase
      .from("organization_members")
      .select("role,status")
      .eq("organization_id", validation.record.organizationId)
      .eq("user_id", userData.user.id)
      .maybeSingle();
    const okRole =
      membership &&
      membership.status === "ACTIVE" &&
      (membership.role === "OWNER" || membership.role === "ADMIN");
    if (!okRole) {
      return clearCookieRedirect("/app/github/installations?status=organization_admin_required");
    }
  }

  // Locate the user's connected GitHub account record.
  const { data: conn } = await admin
    .from("github_connections" as never)
    .select("id,connection_status")
    .eq("user_id", userData.user.id)
    .eq("connection_status", "CONNECTED")
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!conn) {
    return clearCookieRedirect(
      `/app/github/installations?status=verification_required&pending_installation_id=${encodeURIComponent(rawInstallationId)}`,
    );
  }
  const connectionId = String((conn as Record<string, unknown>)["id"]);

  const tokenResult = await getValidGitHubUserAccessToken({
    admin,
    userId: userData.user.id,
    connectionId,
    clientId: config.clientId,
    clientSecret: config.clientSecret,
  });

  if (!tokenResult.ok) {
    const nextStatus =
      tokenResult.code === "REAUTHORIZATION_REQUIRED"
        ? "reauthorization_required"
        : "verification_required";
    return clearCookieRedirect(
      `/app/github/installations?status=${nextStatus}&pending_installation_id=${encodeURIComponent(rawInstallationId)}`,
    );
  }

  const check = await verifyUserOwnsInstallation({
    userAccessToken: tokenResult.accessToken,
    installationId: installationIdNum,
    expectedAppId: config.appId,
    apiVersion: config.apiVersion,
  });

  if (!check.verified || !check.installation) {
    return clearCookieRedirect("/app/github/installations?status=installation_not_verified");
  }

  const inst = check.installation;
  const nowIso = new Date().toISOString();
  const { data: instRow, error: instErr } = await admin
    .from("github_installations" as never)
    .upsert(
      {
        github_installation_id: inst.id,
        account_github_id: inst.accountGithubId ?? 0,
        account_login: inst.accountLogin ?? "unknown",
        account_type: inst.accountType ?? "User",
        repository_selection: inst.repositorySelection,
        permissions: inst.permissions,
        status: inst.suspendedAt ? "SUSPENDED" : "ACTIVE",
        suspended_at: inst.suspendedAt,
        last_synced_at: nowIso,
        updated_at: nowIso,
      } as never,
      { onConflict: "github_installation_id" },
    )
    .select("id")
    .single();

  if (instErr || !instRow) {
    return clearCookieRedirect("/app/github/installations?status=persistence_failed");
  }

  const installationRowId = String((instRow as Record<string, unknown>)["id"]);
  let bindErr: { message?: string } | null = null;
  if (validation.record.organizationId) {
    const res = await admin.from("github_installation_bindings" as never).upsert(
      {
        installation_id: installationRowId,
        connection_id: connectionId,
        user_id: userData.user.id,
        organization_id: validation.record.organizationId,
        verified_at: nowIso,
        status: "ACTIVE",
      } as never,
      { onConflict: "installation_id,user_id,organization_id" },
    );
    bindErr = res.error;
  } else {
    const { data: existingPersonal } = await admin
      .from("github_installation_bindings" as never)
      .select("id")
      .eq("installation_id", installationRowId)
      .eq("user_id", userData.user.id)
      .is("organization_id", null)
      .maybeSingle();
    if (existingPersonal) {
      const res = await admin
        .from("github_installation_bindings" as never)
        .update({ connection_id: connectionId, verified_at: nowIso, status: "ACTIVE" } as never)
        .eq("id", String((existingPersonal as Record<string, unknown>)["id"]));
      bindErr = res.error;
    } else {
      const res = await admin.from("github_installation_bindings" as never).insert({
        installation_id: installationRowId,
        connection_id: connectionId,
        user_id: userData.user.id,
        organization_id: null,
        verified_at: nowIso,
        status: "ACTIVE",
      } as never);
      bindErr = res.error;
    }
  }

  if (bindErr) {
    return clearCookieRedirect("/app/github/installations?status=persistence_failed");
  }

  // Trigger bounded initial repository discovery & user-level access mapping.
  // Installation remains verified even if repository discovery fails or is partial —
  // never discard sync errors or force reinstallation to retry synchronization.
  let syncResult: GitHubSyncResult;
  try {
    syncResult = await syncInstallationRepositoriesForUser({
      admin,
      userId: userData.user.id,
      installationRowId,
      githubInstallationId: inst.id,
      userAccessToken: tokenResult.accessToken,
      organizationId: validation.record.organizationId,
      apiVersion: config.apiVersion,
      requestId,
    });
  } catch (err) {
    console.warn(
      "[orbit][github-setup] repository sync threw exception",
      JSON.stringify({
        requestId,
        installationId: installationRowId,
        errorName: err instanceof Error ? err.name : "UnknownError",
      }),
    );
    syncResult = {
      ok: false,
      status: "SYNC_FAILED",
      discoveredCount: 0,
      persistedCount: 0,
      authorizedCount: 0,
      skippedCount: 0,
      failedCount: 0,
      revokedCount: 0,
      incomplete: true,
      hasMore: false,
      nextPage: 1,
      retryable: true,
      syncRunId: null,
      failureCategories: ["PROVIDER_ERROR"],
      error: "Repository synchronization failed unexpectedly. Retry synchronization to recover.",
      retryAfterSeconds: null,
      rateLimitResetAt: null,
    };
  }

  let retryQueued = false;
  if (!syncResult.ok && (syncResult.hasMore || syncResult.retryable)) {
    const enqueueRes = await enqueueInstallationSyncJob({
      admin,
      installationRowId,
      githubInstallationId: inst.id,
      startPage: syncResult.nextPage ?? 1,
      action: syncResult.hasMore ? "continuation" : "initial_sync",
      requestId,
    });
    retryQueued = enqueueRes.ok && (enqueueRes.queued || enqueueRes.duplicate);
  }

  await recordAuditEvent({
    actorUserId: userData.user.id,
    organizationId: validation.record.organizationId,
    eventType: "GITHUB_INSTALLATION_VERIFIED",
    targetType: "github_installation",
    targetId: installationRowId,
    requestId,
    metadata: {
      githubInstallationId: inst.id,
      accountType: inst.accountType ?? "unknown",
      syncStatus: syncResult.status,
      discoveredCount: syncResult.discoveredCount,
      persistedCount: syncResult.persistedCount,
      authorizedCount: syncResult.authorizedCount,
      failedCount: syncResult.failedCount,
      skippedCount: syncResult.skippedCount,
      incomplete: syncResult.incomplete,
      hasMore: syncResult.hasMore,
      retryQueued,
      failureCategories: syncResult.failureCategories.join(",") || null,
    },
  });

  const redirectParams = new URLSearchParams({
    status: "verified",
    sync_status: syncResult.status,
    installation_id: installationRowId,
    discovered: String(syncResult.discoveredCount),
    persisted: String(syncResult.persistedCount),
    failed: String(syncResult.failedCount),
    request_id: requestId,
  });
  if (syncResult.incomplete || syncResult.hasMore) {
    redirectParams.set("incomplete", "1");
  }
  if (retryQueued) {
    redirectParams.set("retry_queued", "1");
  }

  return clearCookieRedirect(`/app/github/installations?${redirectParams.toString()}`);
}
