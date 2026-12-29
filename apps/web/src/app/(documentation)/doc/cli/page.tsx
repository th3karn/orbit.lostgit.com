import { Badge, CodeBlock } from "@orbit/ui";

export const metadata = {
  title: "CLI Documentation",
};

export default function DocCliPage() {
  return (
    <div className="max-w-3xl space-y-8">
      <div className="space-y-2">
        <Badge variant="success">Phase 01–03 CLI</Badge>
        <h1 className="text-3xl font-semibold tracking-tight">Orbit CLI Reference</h1>
        <p className="text-sm text-[var(--orbit-fg-muted)] leading-relaxed">
          Discovery and planning commands (`scan`, `analyze`, `clean`, `sleep`) remain
          non-destructive by default. Filesystem mutations require explicit plan confirmation
          (`orbit plan apply &lt;id&gt; --confirm &lt;id&gt;`), and permanent purges require
          separate irreversible acknowledgement.
        </p>
      </div>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Discovery &amp; Storage Intelligence</h2>
        <CodeBlock
          language="bash"
          title="scan, analyze, duplicates, storage, deps, insights, history, index, and report"
          code={`orbit --help\norbit --version\norbit doctor\norbit scan [directory] --json\norbit analyze [directory] --mode standard --incremental\norbit report [directory] --format html --output report.html --redact-paths`}
        />
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Cleanup, Hibernation, Wake &amp; Recovery</h2>
        <CodeBlock
          language="bash"
          title="Phase 03 lifecycle and recovery commands"
          code={`orbit status [path]\norbit clean [path] --caches --dependencies\norbit sleep [path] --dry-run\norbit plan show <plan-id>\norbit plan apply <plan-id> --confirm <plan-id>\norbit wake [path] --verify\norbit dev [path] --dry-run\norbit recovery list\norbit recovery restore <operation-id>\norbit recovery purge <operation-id> --confirm-purge <operation-id>\norbit protect [path]\norbit unprotect [path]\norbit operations list\norbit operations reconcile\norbit policy list\norbit schedule status`}
        />
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Exit Codes</h2>
        <ul className="space-y-1.5 text-sm text-[var(--orbit-fg-muted)]">
          <li>
            <code className="font-mono text-[var(--orbit-fg)]">0</code> — Completed successfully
          </li>
          <li>
            <code className="font-mono text-[var(--orbit-fg)]">1</code> — Runtime failure or
            inaccessible path
          </li>
          <li>
            <code className="font-mono text-[var(--orbit-fg)]">2</code> — Invalid CLI arguments
          </li>
          <li>
            <code className="font-mono text-[var(--orbit-fg)]">3</code> — Completed with partial
            recoverable failures
          </li>
          <li>
            <code className="font-mono text-[var(--orbit-fg)]">10</code> — Explicit authorization
            required
          </li>
          <li>
            <code className="font-mono text-[var(--orbit-fg)]">11</code> — Unsafe filesystem
            candidate or unsupported platform boundary
          </li>
          <li>
            <code className="font-mono text-[var(--orbit-fg)]">12</code> — Stale, modified, or
            expired plan
          </li>
          <li>
            <code className="font-mono text-[var(--orbit-fg)]">13</code> — Target project protected
          </li>
          <li>
            <code className="font-mono text-[var(--orbit-fg)]">14</code> — Restoration blocked
            (e.g., lockfile conflict or missing manager)
          </li>
          <li>
            <code className="font-mono text-[var(--orbit-fg)]">15</code> — Cross-process operation
            lock conflict
          </li>
          <li>
            <code className="font-mono text-[var(--orbit-fg)]">16</code> — Pending incomplete
            journal recovery required
          </li>
          <li>
            <code className="font-mono text-[var(--orbit-fg)]">130</code> — Cancelled via Ctrl+C
          </li>
        </ul>
      </section>

      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <h2 className="text-lg font-semibold">Planned Future Commands</h2>
          <Badge variant="neutral">Not Yet Implemented</Badge>
        </div>
        <p className="text-sm text-[var(--orbit-fg-muted)] leading-relaxed">
          Shared store migration and cloud runtime commands remain disabled for Phase 04+:{" "}
          <code className="font-mono text-xs">install</code>,{" "}
          <code className="font-mono text-xs">optimize</code>,{" "}
          <code className="font-mono text-xs">migrate</code>,{" "}
          <code className="font-mono text-xs">cloud</code>,{" "}
          <code className="font-mono text-xs">workspace</code>, and{" "}
          <code className="font-mono text-xs">runtime</code>.
        </p>
      </section>
    </div>
  );
}
