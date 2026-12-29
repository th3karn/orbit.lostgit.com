import { Badge, CodeBlock } from "@orbit/ui";

export const metadata = { title: "Package Manager Migration" };

export default function DocMigrationPage() {
  return (
    <div className="max-w-3xl space-y-6">
      <div className="space-y-2">
        <Badge variant="accent">Safe Migration</Badge>
        <h1 className="text-3xl font-semibold tracking-tight">Package Manager Migration</h1>
        <p className="text-sm text-[var(--orbit-fg-muted)] leading-relaxed">
          Phase 04 supports safe, staged, reversible <code>npm -&gt; pnpm</code> migration. Yarn and
          Bun projects are assessed honestly and marked for manual review or unsupported rather than
          guessed.
        </p>
      </div>
      <CodeBlock
        language="bash"
        title="Staged migration workflow"
        code={`orbit migrate check .\norbit migrate plan . --to pnpm\norbit migrate stage <plan-id>\norbit migrate diff <plan-id>\norbit migrate apply <plan-id> --confirm <plan-id>\norbit migrate rollback <migration-id>`}
      />
    </div>
  );
}
