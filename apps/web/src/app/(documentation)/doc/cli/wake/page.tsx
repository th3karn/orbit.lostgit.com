import { Badge, CodeBlock } from "@orbit/ui";

export const metadata = { title: "CLI: orbit wake" };

export default function DocCliWakePage() {
  return (
    <div className="max-w-3xl space-y-6">
      <div className="space-y-2">
        <Badge variant="accent">CLI Reference</Badge>
        <h1 className="text-3xl font-semibold tracking-tight">orbit wake</h1>
        <p className="text-sm text-[var(--orbit-fg-muted)] leading-relaxed">
          Restore hibernated project dependencies from same-volume Orbit quarantine or invoke the
          detected package manager with strict lockfile flags and `--ignore-scripts` by default.
        </p>
      </div>
      <CodeBlock
        language="bash"
        title="Restoration modes"
        code={`orbit wake [path] --verify\norbit wake [path] --from-quarantine\norbit wake [path] --reinstall [--offline] [--trust-scripts] [--allow-lockfile-change]`}
      />
    </div>
  );
}
