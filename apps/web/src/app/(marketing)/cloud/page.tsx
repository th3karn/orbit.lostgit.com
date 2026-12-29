import type { Metadata } from "next";
import Link from "next/link";
import { Badge, Button, Card, CardDescription, CardHeader, CardTitle } from "@orbit/ui";

export const metadata: Metadata = {
  title: "Orbit Cloud (Planned)",
  description:
    "Upcoming isolated cloud development workspaces, remote builds, and live previews planned for Phases 08–15.",
};

export default function CloudPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-8 px-4 py-14 sm:px-6">
      <div className="space-y-3">
        <Badge variant="neutral">Planned · Phases 08–15</Badge>
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Orbit Cloud</h1>
        <p className="text-sm text-[var(--orbit-fg-muted)] sm:text-base">
          Cloud workspaces, GitHub synchronization, browser terminals, and remote build workers are
          planned future infrastructure. No cloud execution endpoints, regions, or paid plans exist
          yet. Local Orbit CLI and Desktop remain independent of cloud accounts.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Isolated Execution Boundary</CardTitle>
            <CardDescription>
              Future user code builds will execute strictly inside isolated workspace containers
              outside Next.js route handlers.
            </CardDescription>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>No Fake Waitlists or Pricing</CardTitle>
            <CardDescription>
              Check the roadmap for authentic phase status as Supabase, GitHub, and workspace
              services are implemented.
            </CardDescription>
          </CardHeader>
        </Card>
      </div>

      <Button asChild variant="outline">
        <Link href="/roadmap">View Development Roadmap</Link>
      </Button>
    </div>
  );
}
