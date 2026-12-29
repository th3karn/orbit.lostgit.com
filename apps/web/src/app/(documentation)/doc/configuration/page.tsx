import { Badge, CodeBlock } from "@orbit/ui";

export const metadata = {
  title: "Configuration",
};

export default function DocConfigurationPage() {
  return (
    <div className="max-w-3xl space-y-6">
      <div className="space-y-2">
        <Badge variant="success">Available</Badge>
        <h1 className="text-3xl font-semibold tracking-tight">Configuration</h1>
        <p className="text-sm text-[var(--orbit-fg-muted)] leading-relaxed">
          Orbit validates configuration via Zod schemas using data-only JSON files (
          <code className="font-mono text-xs">orbit.config.json</code> or{" "}
          <code className="font-mono text-xs">.orbitrc.json</code>). JavaScript config files are
          never executed.
        </p>
      </div>

      <div className="space-y-2 text-sm text-[var(--orbit-fg-muted)]">
        <h2 className="text-base font-semibold text-[var(--orbit-fg)]">Precedence Order</h2>
        <ol className="list-decimal pl-5 space-y-1">
          <li>Explicit CLI flags (`--depth`, `--concurrency`, `--json`, `--no-size`)</li>
          <li>Directory `orbit.config.json` or `.orbitrc.json`</li>
          <li>Application defaults (`maxDepth: 8`, `concurrency: 8`, `measureStorage: true`)</li>
        </ol>
      </div>

      <CodeBlock
        language="json"
        title="Example orbit.config.json"
        code={`{\n  "maxDepth": 6,\n  "concurrency": 8,\n  "measureStorage": true,\n  "followSymlinks": false,\n  "outputFormat": "table",\n  "logLevel": "warn"\n}`}
      />
    </div>
  );
}
