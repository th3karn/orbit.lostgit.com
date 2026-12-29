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

export default async function WorkspaceBuildSettingsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Build Settings</h1>
        <Badge variant="neutral">Phase 12 Defaults</Badge>
      </div>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Retention &amp; Cache Safety</CardTitle>
          <CardDescription>
            Secret-bearing builds and untrusted forks default to disabled task output caching.
            Artifact retention defaults to 30 days; cache retention defaults to 14 days.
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
