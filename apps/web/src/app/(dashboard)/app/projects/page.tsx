import Link from "next/link";
import { FolderGit2 } from "lucide-react";
import { toCloudProjectDTO } from "@orbit/database";
import { Badge, Button, EmptyState } from "@orbit/ui";
import { ProjectsManager } from "@/components/projects-manager";
import { createOrbitServerClient } from "@/lib/supabase/server";
import { getServerSessionSnapshot } from "@/lib/supabase/session";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Projects",
};

export default async function DashboardProjectsPage() {
  const session = await getServerSessionSnapshot();

  if (session.user) {
    const supabase = await createOrbitServerClient();
    const [{ data: workspaces }, { data: projects }] = supabase
      ? await Promise.all([
          supabase.from("workspaces").select("id,name").order("created_at", { ascending: false }),
          supabase.from("cloud_projects").select("*").order("created_at", { ascending: false }),
        ])
      : [{ data: [] }, { data: [] }];

    return (
      <div className="max-w-5xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Projects</h1>
            <p className="text-sm text-[var(--orbit-fg-muted)]">
              Manage authorized cloud project metadata and inspect local CLI reports under
              /app/storage.
            </p>
          </div>
          <Badge variant="success">Live</Badge>
        </div>
        <ProjectsManager
          workspaces={workspaces ?? []}
          initialProjects={(projects ?? []).map(toCloudProjectDTO)}
        />
      </div>
    );
  }

  return (
    <div className="max-w-5xl space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Projects</h1>
          <p className="text-sm text-[var(--orbit-fg-muted)]">
            Discovered repositories from local CLI exports or signed-in Orbit Cloud metadata.
          </p>
        </div>
        <Badge variant="neutral">Local Import Ready</Badge>
      </div>

      <EmptyState
        icon={<FolderGit2 className="h-5 w-5" />}
        title="Inspect local projects in Storage Intelligence or sign in"
        description="To explore local projects in the browser today without uploading anything, export `orbit report . --format json --redact-paths` and open it under /app/storage."
        action={
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="primary" size="sm">
              <Link href="/app/storage">Open Storage Viewer</Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link href="/login?next=/app/projects">Sign in</Link>
            </Button>
          </div>
        }
      />
    </div>
  );
}
