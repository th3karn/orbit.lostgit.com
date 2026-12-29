import { Badge, CodeBlock } from "@orbit/ui";

export const metadata = { title: "Safe Cleanup & Containment" };

export default function DocCleanupPage() {
  return (
    <div className="max-w-3xl space-y-6">
      <div className="space-y-2">
        <Badge variant="accent">Phase 03 Engine</Badge>
        <h1 className="text-3xl font-semibold tracking-tight">Safe Cleanup &amp; Containment</h1>
        <p className="text-sm text-[var(--orbit-fg-muted)] leading-relaxed">
          Orbit enforces strict separation between classification, dry-run planning, explicit
          authorization, and contained filesystem execution.
        </p>
      </div>
      <ul className="list-disc space-y-1.5 pl-5 text-sm text-[var(--orbit-fg-muted)]">
        <li>Defaults exclusively to non-destructive dry-run planning.</li>
        <li>
          Verifies project manifests, lockfiles, protections, and ancestor paths via non-following
          `lstat`.
        </li>
        <li>
          Excludes global package stores and requires review opt-in for `dist`/`build`/`.next`
          outputs.
        </li>
        <li>
          Invalidates stale plans immediately whenever files, lockfiles, or protections change.
        </li>
      </ul>
      <CodeBlock
        language="bash"
        title="Dry-run cleanup & explicit execution"
        code={`orbit clean . --caches\norbit plan show <plan-id>\norbit plan apply <plan-id> --confirm <plan-id>`}
      />
    </div>
  );
}
