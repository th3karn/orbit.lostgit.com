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

export default async function RepoBranchesPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold tracking-tight">Branch Explorer</h1>
        <Badge variant="neutral">Read-Only</Badge>
      </div>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Authorized Branch Selection</CardTitle>
          <CardDescription className="font-mono text-xs">
            GET /api/v1/github/repositories/{id}/branches
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-sm text-[var(--orbit-fg-muted)]">
          <p>
            Resolves selected branches (including slash and Unicode branch names) to immutable
            40-character commit SHAs for consistent static analysis.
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
