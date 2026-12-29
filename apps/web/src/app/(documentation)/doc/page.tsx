import Link from "next/link";
import { Badge, Card, CardDescription, CardHeader, CardTitle } from "@orbit/ui";

export const metadata = {
  title: "Documentation",
};

export default function DocOverviewPage() {
  return (
    <div className="max-w-3xl space-y-8">
      <div className="space-y-3">
        <Badge variant="accent">Phase 1 Documentation</Badge>
        <h1 className="text-3xl font-semibold tracking-tight">Orbit Documentation</h1>
        <p className="text-sm sm:text-base text-[var(--orbit-fg-muted)] leading-relaxed">
          Orbit is an open-source workspace and dependency storage platform by LostGit Solutions.
          Phase 1 delivers the monorepo architecture, TypeScript scanner and storage analyzer, and
          working CLI commands.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Link href="/doc/installation" className="block">
          <Card className="h-full hover:border-[var(--orbit-accent)]/50 transition-colors">
            <CardHeader>
              <CardTitle>Installation</CardTitle>
              <CardDescription>
                Prerequisites, pnpm setup, and running Orbit locally from the monorepo.
              </CardDescription>
            </CardHeader>
          </Card>
        </Link>
        <Link href="/doc/cli" className="block">
          <Card className="h-full hover:border-[var(--orbit-accent)]/50 transition-colors">
            <CardHeader>
              <CardTitle>CLI Reference</CardTitle>
              <CardDescription>
                Operational commands (scan, stats, doctor) and planned Phase 2+ commands.
              </CardDescription>
            </CardHeader>
          </Card>
        </Link>
        <Link href="/doc/desktop" className="block">
          <Card className="h-full hover:border-[var(--orbit-accent)]/50 transition-colors">
            <CardHeader>
              <CardTitle>Desktop Shell</CardTitle>
              <CardDescription>
                Tauri 2 architecture, capability permissions, and frontend dev workflow.
              </CardDescription>
            </CardHeader>
          </Card>
        </Link>
        <Link href="/doc/architecture" className="block">
          <Card className="h-full hover:border-[var(--orbit-accent)]/50 transition-colors">
            <CardHeader>
              <CardTitle>System Architecture</CardTitle>
              <CardDescription>
                Package boundaries, storage accounting rules, and Rust migration plan.
              </CardDescription>
            </CardHeader>
          </Card>
        </Link>
      </div>
    </div>
  );
}
