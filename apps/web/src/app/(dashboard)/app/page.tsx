import Link from "next/link";
import { CloudOff, Settings, Terminal, UserCircle } from "lucide-react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  CodeBlock,
  EmptyState,
} from "@orbit/ui";
import { createOrbitServerClient } from "@/lib/supabase/server";
import { getInitials, getServerSessionSnapshot } from "@/lib/supabase/session";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Dashboard Overview",
};

interface OverviewCounts {
  readonly workspaces: number | null;
  readonly projects: number | null;
  readonly organizations: number | null;
}

async function loadSignedInCounts(): Promise<OverviewCounts> {
  const supabase = await createOrbitServerClient();
  if (!supabase) {
    return { workspaces: null, projects: null, organizations: null };
  }

  const [ws, proj, orgs] = await Promise.all([
    supabase.from("workspaces").select("id", { count: "exact", head: true }),
    supabase.from("cloud_projects").select("id", { count: "exact", head: true }),
    supabase.from("organizations").select("id", { count: "exact", head: true }),
  ]);

  return {
    workspaces: ws.error ? null : (ws.count ?? 0),
    projects: proj.error ? null : (proj.count ?? 0),
    organizations: orgs.error ? null : (orgs.count ?? 0),
  };
}

export default async function DashboardOverviewPage() {
  const session = await getServerSessionSnapshot();
  const isSignedIn = Boolean(session.user);
  const counts = isSignedIn ? await loadSignedInCounts() : null;

  const displayName =
    session.profile?.displayName ?? session.user?.email?.split("@")[0] ?? "Orbit Developer";
  const accountStatus = session.profile?.accountStatus ?? "ACTIVE";

  return (
    <div className="max-w-5xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Dashboard Overview</h1>
          <p className="text-sm text-[var(--orbit-fg-muted)]">
            {isSignedIn
              ? `Welcome back, ${displayName}. Manage your Orbit Cloud account, profile, and local tooling.`
              : "Control-plane shell for Orbit Cloud workspaces and remote storage insights."}
          </p>
        </div>
        {isSignedIn ? (
          <Badge variant="success">Cloud Connected</Badge>
        ) : session.cloudState === "CLOUD_CONFIGURED" ? (
          <Badge variant="neutral">Cloud Ready — Not Signed In</Badge>
        ) : (
          <Badge variant="warning">Cloud Backend Not Connected</Badge>
        )}
      </div>

      {isSignedIn && session.user ? (
        <Card>
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--orbit-accent)] text-sm font-semibold text-white">
                {getInitials(displayName)}
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <CardTitle className="text-base truncate">{displayName}</CardTitle>
                  <Badge variant={accountStatus === "ACTIVE" ? "success" : "warning"}>
                    {accountStatus}
                  </Badge>
                </div>
                <CardDescription className="truncate">
                  {session.user.email ?? "No email available"}
                  {session.profile?.username ? ` · @${session.profile.username}` : ""}
                </CardDescription>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button asChild variant="primary" size="sm">
                <Link href="/app/profile">
                  <UserCircle className="h-4 w-4" />
                  Edit Profile
                </Link>
              </Button>
              <Button asChild variant="outline" size="sm">
                <Link href="/app/settings">
                  <Settings className="h-4 w-4" />
                  Settings
                </Link>
              </Button>
            </div>
          </CardHeader>
          {session.profile?.bio ? (
            <CardContent className="pt-0 text-sm text-[var(--orbit-fg-muted)]">
              {session.profile.bio}
            </CardContent>
          ) : null}
        </Card>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader>
            <CardDescription>Connected Cloud Workspaces</CardDescription>
            <CardTitle className="text-2xl font-mono">
              {isSignedIn ? (counts?.workspaces ?? "unavailable") : "0"}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>
              {isSignedIn ? "Cloud Projects" : "Remote Repositories"}
            </CardDescription>
            <CardTitle className="text-2xl font-mono">
              {isSignedIn ? (counts?.projects ?? "unavailable") : "0"}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>{isSignedIn ? "Organizations" : "Local CLI Status"}</CardDescription>
            {isSignedIn ? (
              <CardTitle className="text-2xl font-mono">
                {counts?.organizations ?? "unavailable"}
              </CardTitle>
            ) : (
              <CardTitle className="text-base text-[var(--orbit-success)]">
                Available Offline
              </CardTitle>
            )}
          </CardHeader>
        </Card>
      </div>

      {isSignedIn ? (
        <EmptyState
          icon={<CloudOff className="h-5 w-5" />}
          title="Remote workspace execution is not enabled yet"
          description="Your Supabase account, profile, and RLS-backed database are connected. Automated remote container execution remains disabled until cloud runtime workers are deployed—use Orbit CLI locally today."
          action={
            <Button asChild variant="primary" size="sm">
              <Link href="/doc/cli">
                <Terminal className="h-4 w-4" />
                Open CLI Documentation
              </Link>
            </Button>
          }
        />
      ) : (
        <EmptyState
          icon={<CloudOff className="h-5 w-5" />}
          title={
            session.cloudState === "CLOUD_CONFIGURED"
              ? "Sign in to access your cloud account"
              : "Cloud workspaces are not enabled in Phase 1"
          }
          description="Remote workspace execution, GitHub App synchronization, and Supabase persistence are progressively enabled as backend services are verified. Browser tabs cannot silently inspect local disks—use Orbit CLI locally today."
          action={
            <div className="flex flex-wrap items-center justify-center gap-2">
              {session.cloudState === "CLOUD_CONFIGURED" ? (
                <Button asChild variant="primary" size="sm">
                  <Link href="/login">Sign in</Link>
                </Button>
              ) : null}
              <Button
                asChild
                variant={session.cloudState === "CLOUD_CONFIGURED" ? "outline" : "primary"}
                size="sm"
              >
                <Link href="/doc/cli">
                  <Terminal className="h-4 w-4" />
                  Open CLI Documentation
                </Link>
              </Button>
            </div>
          }
        />
      )}

      <CodeBlock
        title="Scan local projects right now using Orbit CLI"
        language="powershell"
        code={`pnpm orbit scan "."\npnpm orbit stats "."`}
      />
    </div>
  );
}
