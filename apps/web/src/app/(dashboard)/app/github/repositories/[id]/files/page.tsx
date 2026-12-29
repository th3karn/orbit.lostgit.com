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

export default async function RepoFilesPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold tracking-tight">File Explorer</h1>
        <Badge variant="neutral">Read-Only</Badge>
      </div>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Safe Repository File Browsing</CardTitle>
          <CardDescription className="font-mono text-xs">
            GET /api/v1/github/repositories/{id}/tree &amp; /contents
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-sm text-[var(--orbit-fg-muted)]">
          <p>
            Sensitive files (.env, private keys, certificates, credentials) are blocked from
            automatic previews. HTML and SVG are never executed as trusted content.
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
