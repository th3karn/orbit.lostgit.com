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
  title: "Build Cache Layers",
};

export default async function WorkspaceCachePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const layers = [
    {
      name: "L1 — Dependency Cache",
      desc: "Verified package content scoped by registry, compatibility, and tenant.",
    },
    {
      name: "L2 — Framework Cache",
      desc: "Intermediate compiler state (.next/cache, node_modules/.vite). Framework still runs.",
    },
    {
      name: "L3 — Verified Task Output Cache",
      desc: "Complete declared outputs restored after manifest & SHA-256 digest verification.",
    },
  ];

  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Distributed Build Cache</h1>
          <p className="font-mono text-xs text-[var(--orbit-fg-muted)]">{id}</p>
        </div>
        <Badge variant="warning">UNAVAILABLE (No Live Worker)</Badge>
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        {layers.map((layer) => (
          <Card key={layer.name}>
            <CardHeader>
              <CardTitle className="text-sm">{layer.name}</CardTitle>
              <CardDescription className="text-xs">{layer.desc}</CardDescription>
            </CardHeader>
            <CardContent className="font-mono text-xs text-[var(--orbit-fg-muted)]">
              Hits: unavailable · Misses: unavailable
            </CardContent>
          </Card>
        ))}
      </div>

      <Button asChild variant="outline" size="sm">
        <Link href={`/app/workspaces/${encodeURIComponent(id)}/builds`}>Back to Builds</Link>
      </Button>
    </div>
  );
}
