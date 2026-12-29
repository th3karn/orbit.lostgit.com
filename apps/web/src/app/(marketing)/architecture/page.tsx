import type { Metadata } from "next";
import Link from "next/link";
import { Badge, Card, CardContent, CardHeader, CardTitle } from "@orbit/ui";

export const metadata: Metadata = {
  title: "Technical Architecture",
  description:
    "Single-domain Next.js web app, acyclic TypeScript workspace packages, 12 Rust crates, and package-manager delegation.",
};

export default function ArchitecturePage() {
  return (
    <div className="mx-auto max-w-5xl space-y-8 px-4 py-14 sm:px-6">
      <div className="space-y-3">
        <Badge variant="neutral">ADR-001 through ADR-038</Badge>
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
          Technical Architecture
        </h1>
        <p className="text-sm text-[var(--orbit-fg-muted)] sm:text-base">
          Orbit separates user interfaces, portable TypeScript domain engines, native Rust
          filesystem primitives, and future isolated cloud workers inside one monorepo.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Why Orbit Delegates Resolution to Existing Package Managers</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm text-[var(--orbit-fg-muted)]">
          <p>
            Instead of inventing a proprietary package resolver, Orbit integrates with{" "}
            <strong className="text-[var(--orbit-fg)]">pnpm</strong> for content-addressable
            hard-link sharing while preserving npm, Yarn, and Bun projects during ordinary commands.
          </p>
          <p>
            Logical <code>node_modules</code> size is never equated with physical disk blocks.
            Hard-link identities are tracked explicitly, cross-volume sharing limitations are
            surfaced, and unavailable OS block measurements return <code>null</code> honestly.
          </p>
          <Link
            href="/doc/architecture"
            className="inline-block text-xs font-medium text-[var(--orbit-accent)] hover:underline"
          >
            Read deep-dive architecture docs →
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}
