import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@orbit/ui";

export const metadata = {
  title: "Changelog",
};

export default function ChangelogPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-14 sm:px-6 space-y-8">
      <div className="space-y-2">
        <Badge variant="accent">Release History</Badge>
        <h1 className="text-3xl font-semibold tracking-tight">Changelog</h1>
        <p className="text-sm text-[var(--orbit-fg-muted)]">
          Verified engineering milestones for the Orbit monorepo.
        </p>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <CardTitle>v0.1.0 — Phase 1 Foundation</CardTitle>
            <Badge variant="success">Current</Badge>
          </div>
          <CardDescription>
            Monorepo architecture, shared TypeScript core engine, working CLI, and web/desktop
            shells.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="space-y-2 text-sm text-[var(--orbit-fg-muted)]">
            <li>
              • Initialized pnpm + Turborepo + Cargo monorepo structure under @orbit/* internal
              packages.
            </li>
            <li>
              • Implemented read-only project scanner supporting npm, pnpm, Yarn, Bun, 15+
              frameworks, and monorepo workspaces.
            </li>
            <li>
              • Implemented storage analyzer with IEC formatting, symlink/junction guards, and
              inode-based unique content tracking.
            </li>
            <li>
              • Shipped Orbit CLI commands: scan, stats, and doctor with JSON automation output and
              Ctrl+C cancellation.
            </li>
            <li>
              • Built shared @orbit/ui design system, Next.js web application routes, and Tauri 2
              desktop foundation.
            </li>
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
