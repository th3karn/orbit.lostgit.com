import Link from "next/link";
import { FolderGit2 } from "lucide-react";
import { Badge, Button, EmptyState } from "@orbit/ui";

export const metadata = {
  title: "Projects",
};

export default function DashboardProjectsPage() {
  return (
    <div className="max-w-5xl space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Projects</h1>
          <p className="text-sm text-[var(--orbit-fg-muted)]">
            Discovered repositories from local Phase 02 exports or future Orbit Cloud workspace
            sync.
          </p>
        </div>
        <Badge variant="neutral">Local Import Ready</Badge>
      </div>

      <EmptyState
        icon={<FolderGit2 className="h-5 w-5" />}
        title="Inspect local projects in Storage Intelligence or CLI"
        description="Remote repository sync is scheduled for Orbit Cloud phases. To explore local projects in the browser today without uploading anything, export `orbit report . --format json --redact-paths` and open it under /app/storage."
        action={
          <div className="flex gap-2">
            <Button asChild variant="primary" size="sm">
              <Link href="/app/storage">Open Storage Viewer</Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link href="/doc/cli">View CLI Commands</Link>
            </Button>
          </div>
        }
      />
    </div>
  );
}
