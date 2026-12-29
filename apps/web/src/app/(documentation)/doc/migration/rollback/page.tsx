import { Badge, CodeBlock } from "@orbit/ui";

export const metadata = { title: "Migration Rollback" };

export default function DocMigrationRollbackPage() {
  return (
    <div className="max-w-3xl space-y-6">
      <div className="space-y-2">
        <Badge variant="success">Reversible</Badge>
        <h1 className="text-3xl font-semibold tracking-tight">Migration Rollback</h1>
        <p className="text-sm text-[var(--orbit-fg-muted)] leading-relaxed">
          Before modifying a project, Orbit saves exact SHA-256 verified backups of{" "}
          <code>package.json</code>, npm lockfiles, and <code>.npmrc</code> inside AppData and
          quarantines the original <code>node_modules</code> atomically on the same volume via Phase
          03 recovery infrastructure.
        </p>
      </div>
      <ul className="list-disc space-y-1.5 pl-5 text-sm text-[var(--orbit-fg-muted)]">
        <li>
          Detects post-migration user edits and blocks rollback instead of overwriting changes.
        </li>
        <li>Never deletes shared package store files referenced by other projects.</li>
        <li>
          Reports exact rollback level (<code>EXACT_DEPENDENCY_RECOVERY_AVAILABLE</code> vs{" "}
          <code>LOCKED_REINSTALL_REQUIRED</code>).
        </li>
      </ul>
      <CodeBlock
        language="bash"
        title="Roll back an Orbit migration"
        code={`orbit migrate history\norbit migrate rollback <migration-id>`}
      />
    </div>
  );
}
