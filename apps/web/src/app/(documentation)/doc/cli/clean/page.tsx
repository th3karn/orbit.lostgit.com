import { Badge, CodeBlock } from "@orbit/ui";

export const metadata = { title: "CLI: orbit clean & orbit plan" };

export default function DocCliCleanPage() {
  return (
    <div className="max-w-3xl space-y-6">
      <div className="space-y-2">
        <Badge variant="accent">CLI Reference</Badge>
        <h1 className="text-3xl font-semibold tracking-tight">orbit clean &amp; orbit plan</h1>
        <p className="text-sm text-[var(--orbit-fg-muted)] leading-relaxed">
          Generate read-only cleanup plans (`orbit clean`), inspect every candidate and exclusion
          (`orbit plan show`), and execute only with an explicit plan ID match (`orbit plan apply`).
        </p>
      </div>
      <CodeBlock
        language="bash"
        title="Options & workflow"
        code={`orbit clean [path] --caches --dependencies --build-outputs [--permanent] [--json]\norbit plan list\norbit plan show <planId>\norbit plan apply <planId> --confirm <planId> [--ack-permanent] [--quarantine-dir <path>]\norbit plan cancel <planId>`}
      />
      <p className="text-xs text-[var(--orbit-fg-muted)]">
        Non-interactive automation must supply `--confirm &lt;planId&gt;`. Permanent deletion paths
        additionally require `--ack-permanent`. Stale plans whose manifests, lockfiles, protections,
        or expiration timestamps changed fail with exit code <code>12</code>.
      </p>
    </div>
  );
}
