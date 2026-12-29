import { Badge, CodeBlock } from "@orbit/ui";

export const metadata = { title: "CLI: orbit add" };

export default function DocCliAddPage() {
  return (
    <div className="max-w-3xl space-y-6">
      <Badge variant="accent">CLI Reference</Badge>
      <h1 className="text-3xl font-semibold tracking-tight">orbit add</h1>
      <p className="text-sm text-[var(--orbit-fg-muted)]">
        Validates package specifiers strictly against option/shell injection and runs the
        project&apos;s existing package manager via structured argv.
      </p>
      <CodeBlock
        language="bash"
        title="Usage"
        code={`orbit add express --dry-run\norbit add typescript --dev --path .\norbit add sharp --optional --trust-scripts`}
      />
    </div>
  );
}
