import Link from "next/link";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@orbit/ui";

export default async function WorkspaceBuildDetailPage({
  params,
}: {
  params: Promise<{ id: string; buildId: string }>;
}) {
  const { id, buildId } = await params;
  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Build Detail</h1>
          <p className="font-mono text-xs text-[var(--orbit-fg-muted)]">{buildId}</p>
        </div>
        <Badge variant="warning">Unavailable</Badge>
      </div>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Build Timeline &amp; Artifacts</CardTitle>
          <CardDescription>
            No build record found in this unconfigured environment. Producer lineage, task cache
            outcomes (HIT/MISS/BYPASS/CORRUPT), redacted logs, and verified artifact downloads
            appear here when migration 0010 and build workers are active.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild variant="outline" size="sm">
            <Link href={`/app/workspaces/${encodeURIComponent(id)}/builds`}>Back to Builds</Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
