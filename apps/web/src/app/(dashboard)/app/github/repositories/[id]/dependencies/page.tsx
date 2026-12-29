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

export default async function RepoDependenciesPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold tracking-tight">Dependency Intelligence</h1>
        <Badge variant="neutral">Static Analysis</Badge>
      </div>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Remote Manifest & Lockfile Analysis</CardTitle>
          <CardDescription className="font-mono text-xs">
            GET /api/v1/github/repositories/{id}/analysis
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-sm text-[var(--orbit-fg-muted)]">
          <p>
            Powered by @orbit/repository-analysis without executing scripts or installing packages.
            Installed node_modules size is never fabricated from repository metadata alone.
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
