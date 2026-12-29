import { Badge, CodeBlock } from "@orbit/ui";

export const metadata = {
  title: "Self-Host Troubleshooting",
};

export default function DocSelfHostTroubleshootingPage() {
  return (
    <article className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">Self-Host Troubleshooting</h1>
        <Badge variant="neutral">Reference</Badge>
      </div>
      <CodeBlock
        title="Diagnostics"
        language="bash"
        code={`pnpm selfhost:doctor -- --json
pnpm selfhost:status -- --json
pnpm selfhost:logs -- --service orbit-web --tail 100`}
      />
      <ul className="list-disc space-y-1.5 pl-5 text-sm text-[var(--orbit-fg-muted)]">
        <li>
          <strong>Port conflict:</strong> Stop the process holding the port or update{" "}
          <code>ports.*</code> inside your installation config JSON.
        </li>
        <li>
          <strong>Missing backup key:</strong> Restore <code>backup.key</code> from your off-host
          secret vault. Backups fail verification without the matching <code>backupKeyId</code>.
        </li>
        <li>
          <strong>Docker unavailable:</strong> Local CLI, Desktop frontend, and{" "}
          <code>pnpm test:selfhost</code> work without Docker; container startup requires Docker
          Desktop (WSL2) or Linux Docker Engine.
        </li>
      </ul>
    </article>
  );
}
