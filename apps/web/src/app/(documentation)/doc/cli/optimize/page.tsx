import { Badge, CodeBlock } from "@orbit/ui";

export const metadata = { title: "CLI: orbit optimize" };

export default function DocCliOptimizePage() {
  return (
    <div className="max-w-3xl space-y-6">
      <Badge variant="accent">CLI Reference</Badge>
      <h1 className="text-3xl font-semibold tracking-tight">orbit optimize</h1>
      <p className="text-sm text-[var(--orbit-fg-muted)]">
        Strictly read-only recommendation generator surfacing eligible <code>npm -&gt; pnpm</code>{" "}
        migrations and cross-volume store warnings without altering files.
      </p>
      <CodeBlock
        language="bash"
        title="Usage"
        code={`orbit optimize . --dry-run\norbit optimize . --json`}
      />
    </div>
  );
}
