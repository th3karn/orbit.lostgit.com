import { Badge, CodeBlock } from "@orbit/ui";

export const metadata = {
  title: "Reports & Visualization",
};

export default function DocReportsPage() {
  return (
    <div className="max-w-3xl space-y-6">
      <div className="space-y-2">
        <Badge variant="accent">Exports &amp; Security</Badge>
        <h1 className="text-3xl font-semibold tracking-tight">JSON, CSV &amp; HTML Reports</h1>
        <p className="text-sm text-[var(--orbit-fg-muted)] leading-relaxed">
          Export lossless Phase 02 reports via CLI and inspect JSON bundles client-side inside the
          Web Storage Viewer or Desktop Dashboard with zero network transmission.
        </p>
      </div>

      <ul className="list-disc space-y-1.5 pl-5 text-sm text-[var(--orbit-fg-muted)]">
        <li>
          <strong>JSON (`--format json`)</strong>: Preserves exact `bigint` byte counts as decimal
          strings.
        </li>
        <li>
          <strong>CSV (`--format csv`)</strong>: Escapes values strictly per RFC 4180 and
          neutralizes spreadsheet formula injection (`=`, `+`, `-`, `@`).
        </li>
        <li>
          <strong>HTML (`--format html`)</strong>: Self-contained offline document enforcing strict
          HTML escaping and CSP with zero remote scripts or trackers.
        </li>
        <li>
          <strong>Path Redaction (`--redact-paths`)</strong>: Replaces usernames and local root
          directories before sharing reports.
        </li>
      </ul>

      <CodeBlock
        language="bash"
        title="Export sanitized report artifacts"
        code={`pnpm orbit report . --format json --redact-paths --output orbit-report.json\npnpm orbit report . --format csv --section recommendations --output recs.csv\npnpm orbit report . --format html --redact-paths --output report.html`}
      />
    </div>
  );
}
