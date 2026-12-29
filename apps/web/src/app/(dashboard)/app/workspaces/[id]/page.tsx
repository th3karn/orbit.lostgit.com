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

export default async function WorkspaceDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const tabs = ["runtime", "storage", "snapshots", "activity", "settings", "secrets"] as const;

  return (
    <div className="max-w-5xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Cloud Workspace</h1>
          <p className="font-mono text-xs text-[var(--orbit-fg-muted)]">{id}</p>
        </div>
        <Badge variant="warning">Execution Not Provisioned</Badge>
      </div>

      <nav
        aria-label="Workspace tabs"
        className="flex flex-wrap gap-2 border-b border-[var(--orbit-border)] pb-3"
      >
        <Button asChild variant="primary" size="sm">
          <Link href={`/app/workspaces/${encodeURIComponent(id)}/studio`}>Open Orbit Studio</Link>
        </Button>
        <Button asChild variant="outline" size="sm">
          <Link href={`/app/workspaces/${encodeURIComponent(id)}/builds`}>Builds</Link>
        </Button>
        <Button asChild variant="outline" size="sm">
          <Link href={`/app/workspaces/${encodeURIComponent(id)}/cache`}>Cache</Link>
        </Button>
        <Button asChild variant="secondary" size="sm">
          <Link href={`/app/workspaces/${encodeURIComponent(id)}`}>Overview</Link>
        </Button>
        {tabs.map((tab) => (
          <Button key={tab} asChild variant="outline" size="sm">
            <Link href={`/app/workspaces/${encodeURIComponent(id)}/${tab}`}>
              {tab[0]?.toUpperCase()}
              {tab.slice(1)}
            </Link>
          </Button>
        ))}
      </nav>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Lifecycle &amp; Browser IDE Status</CardTitle>
          <CardDescription>
            Browser IDE, interactive terminal, and isolated live previews are planned for Phase 11.
          </CardDescription>
        </CardHeader>
        <CardContent className="text-sm text-[var(--orbit-fg-muted)]">
          Desired and observed workspace states are tracked separately in PostgreSQL and reconciled
          by the trusted runtime worker.
        </CardContent>
      </Card>
    </div>
  );
}
