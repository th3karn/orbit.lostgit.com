import { Badge, CodeBlock } from "@orbit/ui";

export const metadata = { title: "Dependency Graphs" };

export default function DocDependencyGraphsPage() {
  return (
    <div className="max-w-3xl space-y-6">
      <div className="space-y-2">
        <Badge variant="accent">Graph Engine</Badge>
        <h1 className="text-3xl font-semibold tracking-tight">Normalized Dependency Graphs</h1>
        <p className="text-sm text-[var(--orbit-fg-muted)] leading-relaxed">
          Orbit parses <code>package-lock.json</code> (JSON) and <code>pnpm-lock.yaml</code> (using
          the maintained <code>yaml</code> parser) into cycle-safe semantic graphs rather than
          relying on raw text diffs or regex lockfile scraping.
        </p>
      </div>
      <CodeBlock
        language="bash"
        title="Query direct, transitive, and reverse dependencies"
        code={`orbit graph .\norbit graph . --package react\norbit graph . --json`}
      />
    </div>
  );
}
