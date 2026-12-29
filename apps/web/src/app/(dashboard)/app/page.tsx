import Link from "next/link";
import { CloudOff, Terminal } from "lucide-react";
import {
  Badge,
  Button,
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
  CodeBlock,
  EmptyState,
} from "@orbit/ui";

export const metadata = {
  title: "Dashboard Overview",
};

export default function DashboardOverviewPage() {
  return (
    <div className="max-w-5xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Dashboard Overview</h1>
          <p className="text-sm text-[var(--orbit-fg-muted)]">
            Control-plane shell for Orbit Cloud workspaces and remote storage insights.
          </p>
        </div>
        <Badge variant="warning">Cloud Backend Not Connected</Badge>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader>
            <CardDescription>Connected Cloud Workspaces</CardDescription>
            <CardTitle className="text-2xl font-mono">0</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>Remote Repositories</CardDescription>
            <CardTitle className="text-2xl font-mono">0</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>Local CLI Status</CardDescription>
            <CardTitle className="text-base text-[var(--orbit-success)]">
              Available Offline
            </CardTitle>
          </CardHeader>
        </Card>
      </div>

      <EmptyState
        icon={<CloudOff className="h-5 w-5" />}
        title="Cloud workspaces are not enabled in Phase 1"
        description="Remote workspace execution, GitHub App synchronization, and Supabase persistence are scheduled for later phases. Browser tabs cannot silently inspect local disks—use Orbit CLI locally today."
        action={
          <Button asChild variant="primary" size="sm">
            <Link href="/doc/cli">
              <Terminal className="h-4 w-4" />
              Open CLI Documentation
            </Link>
          </Button>
        }
      />

      <CodeBlock
        title="Scan local projects right now using Orbit CLI"
        language="powershell"
        code={`pnpm orbit scan "."\npnpm orbit stats "."`}
      />
    </div>
  );
}
