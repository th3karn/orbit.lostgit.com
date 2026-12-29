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

export default async function RepoCommitsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold tracking-tight">Commit History</h1>
        <Badge variant="neutral">Read-Only</Badge>
      </div>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Chronological Commit Metadata</CardTitle>
          <CardDescription className="font-mono text-xs">
            GET /api/v1/github/repositories/{id}/commits
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-sm text-[var(--orbit-fg-muted)]">
          <p>
            Displays provider-reported commit SHA, message, timestamp, and signature verification
            status without persisting raw author emails or private patches.
          </p>
          <Button asChild variant="outline" size="sm">
            <Link href={`/app/github/repositories/${encodeURIComponent(id)}`}>
              Back to Repository
            </Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
