import Link from "next/link";
import {
  Activity,
  Bell,
  Building2,
  CheckCircle2,
  Circle,
  FolderGit2,
  GitBranch,
  HardDrive,
  Laptop,
  Settings,
  Terminal,
  UserCircle,
} from "lucide-react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  CodeBlock,
} from "@orbit/ui";
import { createOrbitServerClient } from "@/lib/supabase/server";
import { getInitials, getServerSessionSnapshot } from "@/lib/supabase/session";
import { getPublicGitHubStatus } from "@/server/github/config";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Dashboard Overview",
};

interface OverviewMetrics {
  readonly workspaces: number | null;
  readonly projects: number | null;
  readonly organizations: number | null;
  readonly teams: number | null;
  readonly devices: number | null;
  readonly unreadNotifications: number | null;
  readonly githubRepos: number | null;
  readonly githubConnections: number | null;
  readonly recentProjects: readonly {
    id: string;
    name: string;
    framework: string | null;
    status: string;
  }[];
  readonly recentEvents: readonly {
    id: string;
    event_type: string;
    target_type: string;
    created_at: string;
  }[];
}

async function loadSignedInOverview(userId: string): Promise<OverviewMetrics> {
  const supabase = await createOrbitServerClient();
  if (!supabase) {
    return {
      workspaces: null,
      projects: null,
      organizations: null,
      teams: null,
      devices: null,
      unreadNotifications: null,
      githubRepos: null,
      githubConnections: null,
      recentProjects: [],
      recentEvents: [],
    };
  }

  const [ws, proj, orgs, teams, devs, notifs, ghRepos, ghConn, latestProjects, latestEvents] =
    await Promise.all([
      supabase.from("workspaces").select("id", { count: "exact", head: true }),
      supabase.from("cloud_projects").select("id", { count: "exact", head: true }),
      supabase.from("organizations").select("id", { count: "exact", head: true }),
      supabase.from("teams").select("id", { count: "exact", head: true }),
      supabase.from("devices").select("id", { count: "exact", head: true }).eq("status", "ACTIVE"),
      supabase
        .from("notifications")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .is("read_at", null),
      supabase.from("github_repositories" as never).select("id", { count: "exact", head: true }),
      supabase
        .from("github_connections" as never)
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .eq("connection_status", "CONNECTED"),
      supabase
        .from("cloud_projects")
        .select("id,name,framework,status")
        .order("created_at", { ascending: false })
        .limit(5),
      supabase
        .from("audit_logs")
        .select("id,event_type,target_type,created_at")
        .order("created_at", { ascending: false })
        .limit(5),
    ]);

  return {
    workspaces: ws.error ? null : (ws.count ?? 0),
    projects: proj.error ? null : (proj.count ?? 0),
    organizations: orgs.error ? null : (orgs.count ?? 0),
    teams: teams.error ? null : (teams.count ?? 0),
    devices: devs.error ? null : (devs.count ?? 0),
    unreadNotifications: notifs.error ? null : (notifs.count ?? 0),
    githubRepos: ghRepos.error ? null : (ghRepos.count ?? 0),
    githubConnections: ghConn.error ? null : (ghConn.count ?? 0),
    recentProjects: latestProjects.error ? [] : (latestProjects.data ?? []),
    recentEvents: latestEvents.error ? [] : (latestEvents.data ?? []),
  };
}

const QUICK_ACTIONS = [
  { href: "/app/github/connect", label: "Connect GitHub", icon: GitBranch },
  { href: "/app/projects", label: "Manage Projects", icon: FolderGit2 },
  { href: "/app/organizations", label: "Organizations", icon: Building2 },
  { href: "/app/settings/devices", label: "Link Device", icon: Laptop },
  { href: "/app/storage", label: "Storage Report", icon: HardDrive },
  { href: "/app/profile", label: "Edit Profile", icon: UserCircle },
] as const;

export default async function DashboardOverviewPage() {
  const session = await getServerSessionSnapshot();
  const ghStatus = getPublicGitHubStatus();
  const isSignedIn = Boolean(session.user);
  const metrics = isSignedIn && session.user ? await loadSignedInOverview(session.user.id) : null;

  const displayName =
    session.profile?.displayName ?? session.user?.email?.split("@")[0] ?? "Orbit Developer";
  const accountStatus = session.profile?.accountStatus ?? "ACTIVE";

  const checklist = [
    { done: isSignedIn, label: "Sign in to Orbit Cloud account", href: "/login" },
    {
      done: Boolean(session.profile?.username),
      label: "Set a unique developer username",
      href: "/app/profile",
    },
    {
      done: (metrics?.organizations ?? 0) > 0,
      label: "Create or join an organization",
      href: "/app/organizations",
    },
    {
      done: (metrics?.githubConnections ?? 0) > 0,
      label: "Connect your GitHub App account",
      href: "/app/github/connect",
    },
  ];

  return (
    <div className="max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Dashboard Overview</h1>
          <p className="text-sm text-[var(--orbit-fg-muted)]">
            {isSignedIn
              ? `Welcome back, ${displayName}. Live view of your authorized Orbit workspace data.`
              : "Control plane for Orbit accounts, repositories, storage reports, and local tooling."}
          </p>
        </div>
        {isSignedIn ? (
          <Badge variant="success">Cloud Connected</Badge>
        ) : session.cloudState === "CLOUD_CONFIGURED" ? (
          <Badge variant="neutral">Cloud Ready — Not Signed In</Badge>
        ) : (
          <Badge variant="warning">Local Only</Badge>
        )}
      </div>

      {isSignedIn && session.user ? (
        <Card>
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-4">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--orbit-accent)] text-sm font-semibold text-white">
                {getInitials(displayName)}
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <CardTitle className="truncate text-base">{displayName}</CardTitle>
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
        </Card>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: "Cloud Workspaces", value: isSignedIn ? metrics?.workspaces : 0 },
          { label: "Projects", value: isSignedIn ? metrics?.projects : 0 },
          { label: "Organizations", value: isSignedIn ? metrics?.organizations : 0 },
          { label: "Authorized Repos", value: isSignedIn ? metrics?.githubRepos : 0 },
          { label: "Teams", value: isSignedIn ? metrics?.teams : 0 },
          { label: "Active Devices", value: isSignedIn ? metrics?.devices : 0 },
          {
            label: "Unread Notifications",
            value: isSignedIn ? metrics?.unreadNotifications : 0,
          },
          {
            label: "GitHub App",
            value: ghStatus.state === "CONFIGURED" ? "Configured" : ghStatus.state,
            isText: true,
          },
        ].map((stat) => (
          <Card key={stat.label}>
            <CardHeader className="p-4">
              <CardDescription className="text-xs">{stat.label}</CardDescription>
              <CardTitle className={stat.isText ? "text-sm font-semibold" : "font-mono text-2xl"}>
                {stat.value === null || stat.value === undefined ? "unavailable" : stat.value}
              </CardTitle>
            </CardHeader>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Quick Actions</CardTitle>
          <CardDescription>Jump directly to active workspace workflows.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {QUICK_ACTIONS.map((action) => {
            const Icon = action.icon;
            return (
              <Link
                key={action.href}
                href={action.href}
                className="flex items-center gap-2.5 rounded-md border border-[var(--orbit-border)] px-3 py-2.5 text-sm transition-colors hover:border-[var(--orbit-accent)] hover:bg-[var(--orbit-elevated)]"
              >
                <Icon className="h-4 w-4 text-[var(--orbit-fg-muted)]" />
                <span>{action.label}</span>
              </Link>
            );
          })}
        </CardContent>
      </Card>

      {isSignedIn && metrics ? (
        <div className="grid gap-4 lg:grid-cols-3">
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Recent Projects</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              {metrics.recentProjects.length === 0 ? (
                <p className="text-[var(--orbit-fg-muted)]">
                  No cloud projects registered yet.{" "}
                  <Link href="/app/projects" className="underline hover:text-[var(--orbit-fg)]">
                    Create one
                  </Link>
                  .
                </p>
              ) : (
                metrics.recentProjects.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between gap-2 border-b border-[var(--orbit-border)] pb-2 last:border-0"
                  >
                    <span className="truncate font-medium text-[var(--orbit-fg)]">{p.name}</span>
                    <Badge variant="neutral">{p.framework ?? p.status}</Badge>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-[var(--orbit-fg-muted)]" />
                <CardTitle className="text-sm">Recent Activity</CardTitle>
              </div>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              {metrics.recentEvents.length === 0 ? (
                <p className="text-[var(--orbit-fg-muted)]">No audit activity recorded yet.</p>
              ) : (
                metrics.recentEvents.map((ev) => (
                  <div
                    key={ev.id}
                    className="flex items-center justify-between gap-2 border-b border-[var(--orbit-border)] pb-2 last:border-0"
                  >
                    <span className="truncate font-mono text-[var(--orbit-fg)]">
                      {ev.event_type}
                    </span>
                    <span className="shrink-0 text-[var(--orbit-fg-muted)]">
                      {ev.created_at.slice(0, 10)}
                    </span>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <Bell className="h-4 w-4 text-[var(--orbit-fg-muted)]" />
                <CardTitle className="text-sm">Account Setup Checklist</CardTitle>
              </div>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              {checklist.map((item) => (
                <Link
                  key={item.label}
                  href={item.href}
                  className="flex items-center gap-2 rounded py-1 text-[var(--orbit-fg-muted)] hover:text-[var(--orbit-fg)]"
                >
                  {item.done ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--orbit-success)]" />
                  ) : (
                    <Circle className="h-4 w-4 shrink-0" />
                  )}
                  <span className={item.done ? "line-through opacity-75" : ""}>{item.label}</span>
                </Link>
              ))}
            </CardContent>
          </Card>
        </div>
      ) : null}

      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Terminal className="h-4 w-4 text-[var(--orbit-fg-muted)]" />
              <CardTitle className="text-sm">Local CLI & Execution Capability Boundary</CardTitle>
            </div>
            <Badge variant="neutral">Remote Execution Disabled</Badge>
          </div>
          <CardDescription>
            Browser tabs cannot silently inspect local disks, and remote container execution remains
            disabled until cloud runtime workers are enabled. Use Orbit CLI locally for storage
            scanning and safe cleanup.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <CodeBlock
            title="Scan local projects right now using Orbit CLI"
            language="powershell"
            code={`pnpm orbit scan "."\npnpm orbit stats "."`}
          />
        </CardContent>
      </Card>
    </div>
  );
}
