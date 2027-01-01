import Link from "next/link";
import { AlertTriangle, GitBranch, ShieldAlert } from "lucide-react";
import { describeGitHubConfigState } from "@orbit/github";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
} from "@orbit/ui";
import { createOrbitServerClient } from "@/lib/supabase/server";
import { getServerSessionSnapshot } from "@/lib/supabase/session";
import { getPublicGitHubStatus } from "@/server/github/config";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "GitHub Repositories",
};

interface RepoRow {
  readonly id: string;
  readonly fullName: string;
  readonly visibility: string;
  readonly defaultBranch: string;
  readonly primaryLanguage: string | null;
  readonly connectionStatus: string;
  readonly isArchived: boolean;
}

export default async function GitHubRepositoriesPage() {
  const env = getPublicGitHubStatus();
  const session = await getServerSessionSnapshot();

  let loadError: string | null = null;
  let connectionStatus: string | null = null;
  let installationCount = 0;
  let lastSyncWarning: string | null = null;
  let repositories: RepoRow[] = [];

  if (session.user) {
    const supabase = await createOrbitServerClient();
    if (!supabase) {
      loadError = "Database client is unavailable; authorized repositories could not be queried.";
    } else {
      const [connRes, instRes, repoRes] = await Promise.all([
        supabase
          .from("github_connections" as never)
          .select("connection_status")
          .eq("user_id", session.user.id)
          .order("updated_at", { ascending: false })
          .limit(1)
          .maybeSingle(),
        supabase.from("github_installations" as never).select("id", { count: "exact", head: true }),
        supabase
          .from("github_repositories" as never)
          .select(
            "id,full_name,visibility,default_branch,primary_language,connection_status,is_archived",
          )
          .order("provider_updated_at", { ascending: false })
          .limit(50),
      ]);

      if (connRes.error || instRes.error || repoRes.error) {
        loadError =
          "Unable to load authorized repositories from the database. Retry later; this does not mean zero repositories exist.";
      } else {
        if (connRes.data && typeof connRes.data === "object") {
          connectionStatus = String(
            (connRes.data as Record<string, unknown>)["connection_status"] ?? "",
          );
        }
        installationCount = instRes.count ?? 0;

        if (Array.isArray(repoRes.data)) {
          repositories = (repoRes.data as Array<Record<string, unknown>>).map((r) => ({
            id: String(r["id"] ?? ""),
            fullName: String(r["full_name"] ?? ""),
            visibility: String(r["visibility"] ?? "private"),
            defaultBranch: String(r["default_branch"] ?? "main"),
            primaryLanguage:
              typeof r["primary_language"] === "string" ? r["primary_language"] : null,
            connectionStatus: String(r["connection_status"] ?? "ACTIVE"),
            isArchived: Boolean(r["is_archived"]),
          }));
        }

        if (installationCount > 0) {
          const { data: latestRuns } = await supabase
            .from("github_sync_runs" as never)
            .select("status")
            .eq("job_type", "REPOSITORY_DISCOVERY")
            .order("started_at", { ascending: false })
            .limit(1);

          if (Array.isArray(latestRuns) && latestRuns[0]) {
            const st = String((latestRuns[0] as Record<string, unknown>)["status"] ?? "");
            if (st === "FAILED" || st === "COMPLETED_WITH_WARNINGS") {
              lastSyncWarning = st;
            }
          }
        }
      }
    }
  }

  return (
    <div className="max-w-5xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Repository Explorer</h1>
          <p className="text-sm text-[var(--orbit-fg-muted)]">
            Search, filter, and inspect authorized public, private, and organization repositories.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant={env.state === "CONFIGURED" ? "success" : "warning"}>{env.state}</Badge>
          <Button asChild variant="outline" size="sm">
            <Link href="/app/github/installations">Manage Installations</Link>
          </Button>
        </div>
      </div>

      {lastSyncWarning ? (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-[var(--orbit-fg)]"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
          <div className="space-y-1">
            <p className="font-medium">
              {lastSyncWarning === "FAILED"
                ? "Last repository synchronization failed"
                : "Last repository synchronization was incomplete"}
            </p>
            <p className="text-[var(--orbit-fg-muted)]">
              The list below may be incomplete. Retry synchronization from{" "}
              <Link href="/app/github/installations" className="underline">
                Installations
              </Link>
              .
            </p>
          </div>
        </div>
      ) : null}

      {loadError ? (
        <Card className="border-red-500/40">
          <CardHeader>
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-red-500" />
              <CardTitle className="text-base">Repository query failed</CardTitle>
            </div>
            <CardDescription>{loadError}</CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild variant="outline" size="sm">
              <Link href="/app/github/repositories">Retry</Link>
            </Button>
          </CardContent>
        </Card>
      ) : repositories.length > 0 ? (
        <div className="space-y-2">
          {repositories.map((repo) => (
            <Card key={repo.id}>
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 p-4">
                <div>
                  <CardTitle className="text-sm font-mono">{repo.fullName}</CardTitle>
                  <CardDescription className="text-xs">
                    Default branch: {repo.defaultBranch}
                    {repo.primaryLanguage ? ` · ${repo.primaryLanguage}` : ""}
                  </CardDescription>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge variant="neutral">{repo.visibility}</Badge>
                  {repo.isArchived ? <Badge variant="warning">archived</Badge> : null}
                  <Button asChild variant="outline" size="sm">
                    <Link href={`/app/github/repositories/${repo.id}`}>Inspect</Link>
                  </Button>
                </div>
              </CardHeader>
            </Card>
          ))}
        </div>
      ) : connectionStatus === "REAUTHORIZATION_REQUIRED" ? (
        <EmptyState
          icon={<ShieldAlert className="h-5 w-5" />}
          title="GitHub reauthorization required"
          description="Your GitHub authorization expired or was revoked. Reconnect to view authorized repositories."
          action={
            <Button asChild variant="primary" size="sm">
              <Link href="/app/github/connect">Reconnect GitHub</Link>
            </Button>
          }
        />
      ) : installationCount > 0 && lastSyncWarning ? (
        <EmptyState
          icon={<AlertTriangle className="h-5 w-5" />}
          title="Repositories could not be synchronized"
          description="Your GitHub App installation is verified, but the last repository sync did not finish cleanly. Retry sync instead of reinstalling."
          action={
            <Button asChild variant="primary" size="sm">
              <Link href="/app/github/installations">Retry Synchronization</Link>
            </Button>
          }
        />
      ) : installationCount > 0 ? (
        <EmptyState
          icon={<GitBranch className="h-5 w-5" />}
          title="0 repositories available"
          description="Your latest authorized synchronization completed and found zero repositories accessible to your GitHub account on this installation."
          action={
            <Button asChild variant="outline" size="sm">
              <Link href="/app/github/installations">Sync Installations</Link>
            </Button>
          }
        />
      ) : (
        <EmptyState
          icon={<GitBranch className="h-5 w-5" />}
          title="No authorized repositories connected"
          description={describeGitHubConfigState(env.state)}
          action={
            <Button asChild variant="primary" size="sm">
              <Link href="/app/github/connect">Connect GitHub App</Link>
            </Button>
          }
        />
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Supported Filters & Endpoints</CardTitle>
          <CardDescription className="font-mono text-xs">
            GET
            /api/v1/github/repositories?search=&amp;visibility=&amp;language=&amp;archived=&amp;imported=&amp;sort=updated&amp;page=1
          </CardDescription>
        </CardHeader>
        <CardContent className="text-xs text-[var(--orbit-fg-muted)]">
          GitHub repository size metadata is never misrepresented as installed local node_modules
          disk consumption.
        </CardContent>
      </Card>
    </div>
  );
}
