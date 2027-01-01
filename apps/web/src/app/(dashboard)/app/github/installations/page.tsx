import Link from "next/link";
import { describeGitHubConfigState } from "@orbit/github";
import { Badge, Button } from "@orbit/ui";
import {
  GitHubInstallationsClient,
  type InstallationLatestSync,
  type InstallationListItem,
} from "@/components/github-installations-client";
import { createOrbitServerClient } from "@/lib/supabase/server";
import { getServerSessionSnapshot } from "@/lib/supabase/session";
import { getPublicGitHubStatus } from "@/server/github/config";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "GitHub Installations",
};

export default async function GitHubInstallationsPage({
  searchParams,
}: {
  searchParams: Promise<{
    status?: string;
    sync_status?: string;
    installation_id?: string;
    discovered?: string;
    persisted?: string;
    failed?: string;
    incomplete?: string;
    retry_queued?: string;
    request_id?: string;
  }>;
}) {
  const env = getPublicGitHubStatus();
  const params = await searchParams;
  const session = await getServerSessionSnapshot();

  let connectionStatus: string | null = null;
  let loadError: string | null = null;
  let installations: InstallationListItem[] = [];

  if (session.user) {
    const supabase = await createOrbitServerClient();
    if (!supabase) {
      loadError = "Database client is unavailable; installation status could not be loaded.";
    } else {
      const [connRes, instRes] = await Promise.all([
        supabase
          .from("github_connections" as never)
          .select("connection_status")
          .eq("user_id", session.user.id)
          .order("updated_at", { ascending: false })
          .limit(1)
          .maybeSingle(),
        supabase
          .from("github_installations" as never)
          .select(
            "id,github_installation_id,account_login,account_type,repository_selection,status,last_synced_at",
          )
          .order("updated_at", { ascending: false }),
      ]);

      if (connRes.error) {
        loadError = "Unable to load GitHub connection status right now.";
      } else if (connRes.data && typeof connRes.data === "object") {
        connectionStatus = String(
          (connRes.data as Record<string, unknown>)["connection_status"] ?? "",
        );
      }

      if (instRes.error) {
        loadError = "Unable to load verified GitHub installations right now.";
      } else if (Array.isArray(instRes.data)) {
        const rows = instRes.data as Array<Record<string, unknown>>;
        const ids = rows.map((r) => String(r["id"] ?? "")).filter((id) => id.length > 0);
        const latestSyncMap = new Map<string, InstallationLatestSync>();

        if (ids.length > 0) {
          const { data: syncRuns } = await supabase
            .from("github_sync_runs" as never)
            .select("installation_id,status,warnings,started_at,finished_at")
            .in("installation_id", ids)
            .eq("job_type", "REPOSITORY_DISCOVERY")
            .order("started_at", { ascending: false })
            .limit(Math.min(ids.length * 5, 100));

          if (Array.isArray(syncRuns)) {
            for (const run of syncRuns) {
              const s = run as Record<string, unknown>;
              const instId = String(s["installation_id"] ?? "");
              if (!instId || latestSyncMap.has(instId)) continue;
              latestSyncMap.set(instId, {
                status: String(s["status"] ?? "UNKNOWN"),
                warnings: Array.isArray(s["warnings"]) ? s["warnings"].map((w) => String(w)) : [],
                startedAt: typeof s["started_at"] === "string" ? s["started_at"] : null,
                finishedAt: typeof s["finished_at"] === "string" ? s["finished_at"] : null,
              });
            }
          }
        }

        installations = rows.map((r) => {
          const id = String(r["id"] ?? "");
          return {
            id,
            githubInstallationId: String(r["github_installation_id"] ?? ""),
            accountLogin: String(r["account_login"] ?? "unknown"),
            accountType: String(r["account_type"] ?? "User"),
            repositorySelection: String(r["repository_selection"] ?? "selected"),
            status: String(r["status"] ?? "PENDING"),
            lastSyncedAt: typeof r["last_synced_at"] === "string" ? r["last_synced_at"] : null,
            latestSync: latestSyncMap.get(id) ?? null,
          };
        });
      }
    }
  }

  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">GitHub App Installations</h1>
          <p className="text-sm text-[var(--orbit-fg-muted)]">
            Manage personal and organization installations with explicit Orbit tenant bindings.{" "}
            {env.state !== "CONFIGURED" ? describeGitHubConfigState(env.state) : ""}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant={env.state === "CONFIGURED" ? "success" : "warning"}>{env.state}</Badge>
          <Button asChild variant="outline" size="sm">
            <Link href="/app/github/connect">Connect</Link>
          </Button>
        </div>
      </div>

      <GitHubInstallationsClient
        configured={env.state === "CONFIGURED"}
        connectionStatus={connectionStatus}
        loadError={loadError}
        installations={installations}
        setupParams={{
          status: params.status,
          syncStatus: params.sync_status,
          installationId: params.installation_id,
          discovered: params.discovered,
          persisted: params.persisted,
          failed: params.failed,
          incomplete: params.incomplete,
          retryQueued: params.retry_queued,
          requestId: params.request_id,
        }}
      />
    </div>
  );
}
