import { Badge, CodeBlock } from "@orbit/ui";

export const metadata = {
  title: "Upgrades & Rollback",
};

export default function DocSelfHostUpgradesPage() {
  return (
    <article className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">Upgrades &amp; Rollback</h1>
        <Badge variant="success">Engine Tested</Badge>
      </div>
      <p className="text-sm leading-6 text-[var(--orbit-fg-muted)]">
        <code>pnpm selfhost:upgrade</code> acquires an exclusive migration lock, creates a verified
        encrypted backup before touching state, runs migrations once, and preserves diagnostic state
        if a migration fails so you can roll back cleanly.
      </p>
      <CodeBlock
        title="Safe Upgrade Workflow"
        language="bash"
        code={`pnpm selfhost:upgrade -- --target-version 0.2.0 --dry-run
pnpm selfhost:upgrade -- --target-version 0.2.0`}
      />
    </article>
  );
}
