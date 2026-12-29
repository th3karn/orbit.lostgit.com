import { Badge, CodeBlock } from "@orbit/ui";

export const metadata = { title: "CLI: orbit sleep" };

export default function DocCliSleepPage() {
  return (
    <div className="max-w-3xl space-y-6">
      <div className="space-y-2">
        <Badge variant="accent">CLI Reference</Badge>
        <h1 className="text-3xl font-semibold tracking-tight">orbit sleep</h1>
        <p className="text-sm text-[var(--orbit-fg-muted)] leading-relaxed">
          Prepare and execute controlled project hibernation (`DEPENDENCIES_ONLY`, `CACHES_ONLY`, or
          `STANDARD`), generating a secret-free restoration manifest before removing approved
          directories.
        </p>
      </div>
      <CodeBlock
        language="bash"
        title="Hibernation commands"
        code={`orbit sleep [path] --dry-run\norbit sleep [path] --dependencies-only\norbit sleep [path] --caches-only\norbit sleep [path] --apply <planId> [--ack-workspace] [--permanent --ack-permanent]`}
      />
    </div>
  );
}
