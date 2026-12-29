import Link from "next/link";
import { Cloud } from "lucide-react";
import { Badge, Button, EmptyState } from "@orbit/ui";

export const metadata = {
  title: "Workspaces",
};

export default function DashboardWorkspacesPage() {
  return (
    <div className="max-w-5xl space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Workspaces</h1>
          <p className="text-sm text-[var(--orbit-fg-muted)]">
            Isolated remote container environments outside the Next.js control plane.
          </p>
        </div>
        <Badge variant="neutral">Planned Phase 10</Badge>
      </div>

      <EmptyState
        icon={<Cloud className="h-5 w-5" />}
        title="Remote workspace runtime is not provisioned"
        description="Arbitrary repository code never executes inside Next.js handlers. Isolated container workers and browser terminal/preview proxies will be introduced in Phases 10–11."
        action={
          <Button asChild variant="outline" size="sm">
            <Link href="/doc/cloud">Read Cloud Execution Plan</Link>
          </Button>
        }
      />
    </div>
  );
}
