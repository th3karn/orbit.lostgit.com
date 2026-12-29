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
import { getPublicGitHubStatus } from "@/server/github/config";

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

export default function GitHubDashboardPage() {
  const status = getPublicGitHubStatus();
  const configured = status.state === "CONFIGURED";

  return (
    <div className="max-w-5xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">GitHub Integration</h1>
          <p className="text-sm text-[var(--orbit-fg-muted)]">
            Read-only GitHub App integration for authorized repository discovery, dependency
            intelligence, and Phase 10 cloud workspace preparation.
          </p>
        </div>
        <Badge variant={configured ? "success" : "warning"}>{status.state}</Badge>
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
              <p className="mt-1 font-mono text-xl text-[var(--orbit-fg)]">0</p>
            </div>
            <div className="rounded-md border border-[var(--orbit-border)] p-3">
              <p className="text-xs">Accessible Repositories</p>
              <p className="mt-1 font-mono text-xl text-[var(--orbit-fg)]">0</p>
            </div>
            <div className="rounded-md border border-[var(--orbit-border)] p-3">
              <p className="text-xs">Imported Repositories</p>
              <p className="mt-1 font-mono text-xl text-[var(--orbit-fg)]">0</p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button asChild variant="primary" size="sm">
              <Link href="/app/github/connect">Connect GitHub</Link>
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
