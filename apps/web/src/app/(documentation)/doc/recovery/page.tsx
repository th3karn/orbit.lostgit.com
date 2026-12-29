import { Badge, CodeBlock } from "@orbit/ui";

export const metadata = { title: "Quarantine & Recovery Center" };

export default function DocRecoveryPage() {
  return (
    <div className="max-w-3xl space-y-6">
      <div className="space-y-2">
        <Badge variant="accent">Reversible Isolation</Badge>
        <h1 className="text-3xl font-semibold tracking-tight">Quarantine &amp; Recovery Center</h1>
        <p className="text-sm text-[var(--orbit-fg-muted)] leading-relaxed">
          By default, Orbit isolates removed directories inside a private same-volume quarantine
          using atomic directory renames. Same-volume quarantine does not reclaim physical disk
          blocks until explicitly purged.
        </p>
      </div>
      <ul className="list-disc space-y-1.5 pl-5 text-sm text-[var(--orbit-fg-muted)]">
        <li>Cross-volume moves never silently copy+delete or fall back to permanent deletion.</li>
        <li>
          `orbit recovery restore` checks project root containment and refuses to overwrite newly
          created destination files.
        </li>
        <li>
          `orbit recovery purge` requires `--confirm-purge &lt;id&gt;` and removes Orbit-owned
          quarantine paths without following symlinks.
        </li>
      </ul>
      <CodeBlock
        language="bash"
        title="Quarantine inspection, restoration & explicit purge"
        code={`orbit recovery list\norbit recovery inspect <operation-id>\norbit recovery restore <operation-id>\norbit recovery purge <operation-id> --confirm-purge <operation-id>`}
      />
    </div>
  );
}
