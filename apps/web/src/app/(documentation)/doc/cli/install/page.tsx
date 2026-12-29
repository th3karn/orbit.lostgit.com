import { Badge, CodeBlock } from "@orbit/ui";

export const metadata = { title: "CLI: orbit install" };

export default function DocCliInstallPage() {
  return (
    <div className="max-w-3xl space-y-6">
      <Badge variant="accent">CLI Reference</Badge>
      <h1 className="text-3xl font-semibold tracking-tight">orbit install</h1>
      <p className="text-sm text-[var(--orbit-fg-muted)]">
        Plans or executes dependency installation preserving each project&apos;s package manager
        with lifecycle scripts and <code>.pnpmfile.cjs</code> hooks disabled by default.
      </p>
      <CodeBlock
        language="bash"
        title="Usage"
        code={`orbit install [path] --dry-run\norbit install [path] --frozen\norbit install [path] --offline\norbit install [path] --trust-scripts --store-dir <dir>`}
      />
    </div>
  );
}
