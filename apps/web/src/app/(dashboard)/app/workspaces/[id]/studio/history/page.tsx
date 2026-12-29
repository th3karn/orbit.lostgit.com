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

export const metadata = {
  title: "Orbit Studio File History",
};

export default async function StudioHistoryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">File Revision History</h1>
        <Badge variant="warning">Requires Active Runtime</Badge>
      </div>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Bounded Workspace File Revisions</CardTitle>
          <CardDescription>
            Stores metadata references separately from live source files and never stores every
            keystroke in PostgreSQL.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild variant="outline" size="sm">
            <Link href={`/app/workspaces/${encodeURIComponent(id)}/studio`}>Back to Studio</Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
