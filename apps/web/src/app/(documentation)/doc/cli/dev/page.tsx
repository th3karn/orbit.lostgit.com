import { Badge, CodeBlock } from "@orbit/ui";

export const metadata = { title: "CLI: orbit dev" };

export default function DocCliDevPage() {
  return (
    <div className="max-w-3xl space-y-6">
      <div className="space-y-2">
        <Badge variant="accent">CLI Reference</Badge>
        <h1 className="text-3xl font-semibold tracking-tight">orbit dev</h1>
        <p className="text-sm text-[var(--orbit-fg-muted)] leading-relaxed">
          Evaluate whether a project is `HIBERNATED`, automatically restore dependencies if missing,
          verify package readiness, and run the project `dev` script only when `--trust-scripts` is
          explicitly confirmed (or preview via `--dry-run`).
        </p>
      </div>
      <CodeBlock
        language="bash"
        title="Automatic wake & dev preview"
        code={`orbit dev [path] --dry-run\norbit dev [path] --trust-scripts [--offline] [--from-quarantine]`}
      />
    </div>
  );
}
