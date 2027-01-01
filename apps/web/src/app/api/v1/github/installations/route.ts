import { createOrbitServerClient } from "@/lib/supabase/server";
import {
  githubErrorResponse,
  githubJsonOk,
  requireGitHubConfiguredAndAuth,
} from "@/server/github/config";

/**
 * Lists GitHub App installations actually bound to the authenticated user or their orgs via RLS.
 * Returns 503 if the database query fails — never returns fake empty success on error.
 */
export async function GET(request: Request) {
  const gate = await requireGitHubConfiguredAndAuth(request);
  if (!gate.ok) return gate.response;
  const { ctx } = gate;

  const supabase = await createOrbitServerClient();
  if (!supabase) {
    return githubErrorResponse(
      "SERVICE_UNAVAILABLE",
      "Database client is unavailable; cannot list verified GitHub installations.",
      ctx.requestId,
    );
  }

  const { data, error } = await supabase
    .from("github_installations" as never)
    .select(
      "id,github_installation_id,account_github_id,account_login,account_type,repository_selection,status,suspended_at,last_synced_at,updated_at",
    )
    .order("updated_at", { ascending: false });

  if (error) {
    return githubErrorResponse(
      "SERVICE_UNAVAILABLE",
      "Failed to query authorized GitHub installations.",
      ctx.requestId,
    );
  }

  const rows = Array.isArray(data) ? data : [];
  const installationIds = rows
    .map((row) => String((row as Record<string, unknown>)["id"] ?? ""))
    .filter((id) => id.length > 0);

  const latestSyncByInstall = new Map<
    string,
    {
      readonly status: string;
      readonly warnings: readonly string[];
      readonly started_at: string | null;
      readonly finished_at: string | null;
    }
  >();

  if (installationIds.length > 0) {
    const { data: syncRuns } = await supabase
      .from("github_sync_runs" as never)
      .select("installation_id,status,warnings,started_at,finished_at")
      .in("installation_id", installationIds)
      .eq("job_type", "REPOSITORY_DISCOVERY")
      .order("started_at", { ascending: false })
      .limit(Math.min(installationIds.length * 5, 100));

    if (Array.isArray(syncRuns)) {
      for (const sr of syncRuns) {
        const s = sr as Record<string, unknown>;
        const instId = String(s["installation_id"] ?? "");
        if (!instId || latestSyncByInstall.has(instId)) continue;
        latestSyncByInstall.set(instId, {
          status: String(s["status"] ?? "UNKNOWN"),
          warnings: Array.isArray(s["warnings"]) ? s["warnings"].map((w) => String(w)) : [],
          started_at: typeof s["started_at"] === "string" ? s["started_at"] : null,
          finished_at: typeof s["finished_at"] === "string" ? s["finished_at"] : null,
        });
      }
    }
  }

  return githubJsonOk(
    {
      installations: rows.map((row) => {
        const r = row as Record<string, unknown>;
        const id = String(r["id"] ?? "");
        return {
          ...r,
          // Serialize BIGINT identifiers as decimal strings to avoid JS Number precision loss.
          github_installation_id: String(r["github_installation_id"] ?? ""),
          account_github_id: String(r["account_github_id"] ?? ""),
          latest_sync: latestSyncByInstall.get(id) ?? null,
        };
      }),
      count: rows.length,
    },
    ctx.requestId,
  );
}
