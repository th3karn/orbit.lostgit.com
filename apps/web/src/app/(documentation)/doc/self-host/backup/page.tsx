import { Badge, CodeBlock } from "@orbit/ui";

export const metadata = {
  title: "Backup & Disaster Recovery",
};

export default function DocSelfHostBackupPage() {
  return (
    <article className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">Backup &amp; Disaster Recovery</h1>
        <Badge variant="success">Verified via Local Drill</Badge>
      </div>
      <p className="text-sm leading-6 text-[var(--orbit-fg-muted)]">
        Backups are encrypted with AES-256-GCM authenticated envelopes using a separate{" "}
        <code>backup.key</code> stored outside backup archives. Every backup includes a versioned
        SHA-256 manifest, verifies before updating <code>latest.json</code>, and preserves the
        previous known-good backup on failure.
      </p>
      <CodeBlock
        title="Backup & Restore into an Empty Destination"
        language="bash"
        code={`# Preview and create verified encrypted backup
pnpm selfhost:backup -- --dry-run
pnpm selfhost:backup

# Restore into an explicit empty directory (safe mode enabled)
pnpm selfhost:restore -- --backup ./backups/<id>.orbit.enc --dest ./restored --key-file ./keys/backup.key --dry-run
pnpm selfhost:restore -- --backup ./backups/<id>.orbit.enc --dest ./restored --key-file ./keys/backup.key`}
      />
      <p className="text-sm leading-6 text-[var(--orbit-fg-muted)]">
        Restored installations boot with outbound mail, webhooks, scheduled jobs, and worker claims
        disabled until you finish checking sign-in, tenant isolation, and artifact SHA-256 digests.
      </p>
    </article>
  );
}
