import Link from "next/link";
import { BUILD_FRAMEWORK_ADAPTERS } from "@orbit/build-contracts";
import { Badge, Button, Card, CardDescription, CardHeader, CardTitle, EmptyState } from "@orbit/ui";
import { Hammer } from "lucide-react";

export const metadata = {
  title: "Workspace Builds",
};

export default async function WorkspaceBuildsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  return (
    <div className="max-w-5xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Remote Builds</h1>
          <p className="font-mono text-xs text-[var(--orbit-fg-muted)]">{id}</p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="warning">Worker Not Provisioned</Badge>
          <Button asChild variant="outline" size="sm">
            <Link href={`/app/workspaces/${encodeURIComponent(id)}/cache`}>Cache Layers</Link>
          </Button>
          <Button asChild variant="secondary" size="sm">
            <Link href={`/app/workspaces/${encodeURIComponent(id)}/builds/settings`}>Settings</Link>
          </Button>
        </div>
      </div>

      <EmptyState
        icon={<Hammer className="h-5 w-5" />}
        title="No remote builds executed"
        description="Remote build workers and Cloudflare R2 artifact storage are not configured on this host. Zero fabricated build history or cache hits are shown. Run pnpm test:builds for local two-worker distributed cache verification."
        action={
          <Button asChild variant="primary" size="sm">
            <Link href={`/app/workspaces/${encodeURIComponent(id)}/studio`}>Open Orbit Studio</Link>
          </Button>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {Object.values(BUILD_FRAMEWORK_ADAPTERS).map((adapter) => (
          <Card key={adapter.framework}>
            <CardHeader className="p-4">
              <div className="flex items-center justify-between">
                <CardTitle className="text-sm capitalize">{adapter.framework}</CardTitle>
                <Badge variant="neutral">{adapter.defaultOutputPaths.join(", ")}</Badge>
              </div>
              <CardDescription className="text-xs">{adapter.notes}</CardDescription>
            </CardHeader>
          </Card>
        ))}
      </div>
    </div>
  );
}
