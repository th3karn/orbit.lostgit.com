import Link from "next/link";
import { GitBranch, Lock, ShieldCheck } from "lucide-react";
import {
  PHASE9_GITHUB_APP_PERMISSIONS,
  PHASE9_WEBHOOK_EVENTS,
  describeGitHubConfigState,
} from "@orbit/github";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@orbit/ui";
import { createOrbitServerClient } from "@/lib/supabase/server";
import { getServerSessionSnapshot } from "@/lib/supabase/session";
import { getPublicGitHubStatus } from "@/server/github/config";
import { getTokenVaultConfig } from "@/server/github/credentials";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "GitHub Integration",
};

const QUICK_LINKS = [
  {
    href: "/app/github/connect",
    title: "Connect GitHub",
    desc: "Start user authorization or App installation.",
  },
  {
    href: "/app/github/installations",
    title: "Installations",
    desc: "Manage personal and org App bindings.",
  },
  {
    href: "/app/github/repositories",
    title: "Repositories",
    desc: "Browse authorized repos with filters.",
  },
  {
    href: "/app/github/import",
    title: "Import Wizard",
    desc: "Metadata-only import into Orbit workspaces.",
  },
  {
    href: "/app/github/activity",
    title: "Sync Activity",
    desc: "Webhook & background sync job history.",
  },
  {
    href: "/app/settings/integrations",
    title: "Connection Settings",
    desc: "Disconnect or review permissions.",
  },
] as const;

interface LiveGitHubCounts {
  readonly installations: number | null;
  readonly repositories: number | null;
  readonly imports: number | null;
  readonly connectionStatus: string | null;
}

async function loadLiveGitHubCounts(userId: string): Promise<LiveGitHubCounts> {
  const supabase = await createOrbitServerClient();
  if (!supabase) {
    return { installations: null, repositories: null, imports: null, connectionStatus: null };
  }

  const [inst, repos, imps, conn] = await Promise.all([
    supabase.from("github_installations" as never).select("id", { count: "exact", head: true }),
    supabase.from("github_repositories" as never).select("id", { count: "exact", head: true }),
    supabase
      .from("github_repository_imports" as never)
      .select("id", { count: "exact", head: true }),
    supabase
      .from("github_connections" as never)
      .select("connection_status")
      .eq("user_id", userId)
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  const connStatus =
    conn.data && typeof conn.data === "object"
      ? String((conn.data as Record<string, unknown>)["connection_status"] ?? "")
      : null;

  return {
    installations: inst.error ? null : (inst.count ?? 0),
    repositories: repos.error ? null : (repos.count ?? 0),
    imports: imps.error ? null : (imps.count ?? 0),
    connectionStatus: conn.error ? null : connStatus || null,
  };
}

export default async function GitHubDashboardPage() {
  const status = getPublicGitHubStatus();
  const vault = await getTokenVaultConfig();
  const session = await getServerSessionSnapshot();
  const configured = status.state === "CONFIGURED";
  const counts = session.user ? await loadLiveGitHubCounts(session.user.id) : null;

  const badgeLabel = counts?.connectionStatus ?? status.state;
  const badgeVariant =
    counts?.connectionStatus === "CONNECTED"
      ? "success"
      : counts?.connectionStatus === "REAUTHORIZATION_REQUIRED" ||
          counts?.connectionStatus === "FAILED"
        ? "error"
        : configured
          ? "neutral"
          : "warning";

  return (
    <div className="max-w-5xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">GitHub Integration</h1>
          <p className="text-sm text-[var(--orbit-fg-muted)]">
            Read-only GitHub App integration for authorized repository discovery, dependency
            intelligence, and cloud workspace preparation. Separate from Supabase GitHub sign-in.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={vault.state === "CONFIGURED" ? "success" : "warning"}>
            Vault: {vault.state}
          </Badge>
          <Badge variant={badgeVariant}>{badgeLabel}</Badge>
        </div>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <GitBranch className="h-4 w-4 text-[var(--orbit-fg-muted)]" />
            <CardTitle className="text-base">Configuration & Authorization Status</CardTitle>
          </div>
          <CardDescription>{describeGitHubConfigState(status.state)}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 text-sm text-[var(--orbit-fg-muted)]">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-md border border-[var(--orbit-border)] p-3">
              <p className="text-xs">Authorized Installations</p>
              <p className="mt-1 font-mono text-xl text-[var(--orbit-fg)]">
                {session.user ? (counts?.installations ?? "unavailable") : "0"}
              </p>
            </div>
            <div className="rounded-md border border-[var(--orbit-border)] p-3">
              <p className="text-xs">Accessible Repositories</p>
              <p className="mt-1 font-mono text-xl text-[var(--orbit-fg)]">
                {session.user ? (counts?.repositories ?? "unavailable") : "0"}
              </p>
            </div>
            <div className="rounded-md border border-[var(--orbit-border)] p-3">
              <p className="text-xs">Imported Repositories</p>
              <p className="mt-1 font-mono text-xl text-[var(--orbit-fg)]">
                {session.user ? (counts?.imports ?? "unavailable") : "0"}
              </p>
            </div>
          </div>

          {vault.state !== "CONFIGURED" ? (
            <p className="text-xs text-[var(--orbit-warning)]">
              Server-only <code>ORBIT_TOKEN_ENCRYPTION_KEY</code> is not configured. Account
              connection fails closed until encryption is enabled; Supabase GitHub login remains
              available.
            </p>
          ) : null}

          <div className="flex flex-wrap gap-2">
            <Button asChild variant="primary" size="sm">
              <Link href="/app/github/connect">
                {counts?.connectionStatus === "CONNECTED"
                  ? "Manage Connection"
                  : counts?.connectionStatus === "REAUTHORIZATION_REQUIRED"
                    ? "Reauthorize GitHub"
                    : "Connect GitHub"}
              </Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link href="/doc/github">Setup Documentation</Link>
            </Button>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {QUICK_LINKS.map((item) => (
          <Link key={item.href} href={item.href} className="group block">
            <Card className="h-full transition-colors group-hover:border-[var(--orbit-accent)]">
              <CardHeader className="p-4">
                <CardTitle className="text-sm">{item.title}</CardTitle>
                <CardDescription className="text-xs">{item.desc}</CardDescription>
              </CardHeader>
            </Card>
          </Link>
        ))}
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Lock className="h-4 w-4 text-[var(--orbit-fg-muted)]" />
              <CardTitle className="text-sm">Least-Privilege Permissions</CardTitle>
            </div>
          </CardHeader>
          <CardContent className="space-y-2 text-xs text-[var(--orbit-fg-muted)]">
            {PHASE9_GITHUB_APP_PERMISSIONS.map((perm) => (
              <div
                key={perm.permission}
                className="flex items-center justify-between border-b border-[var(--orbit-border)] pb-2 last:border-0"
              >
                <span className="font-mono text-[var(--orbit-fg)]">{perm.permission}</span>
                <Badge variant="neutral">{perm.access}</Badge>
              </div>
            ))}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[var(--orbit-fg-muted)]" />
              <CardTitle className="text-sm">Subscribed Webhook Events</CardTitle>
            </div>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-1.5">
            {PHASE9_WEBHOOK_EVENTS.map((ev) => (
              <Badge key={ev} variant="neutral">
                {ev}
              </Badge>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
