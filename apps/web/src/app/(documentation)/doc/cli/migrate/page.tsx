import { Badge, CodeBlock } from "@orbit/ui";

export const metadata = { title: "CLI: orbit migrate" };

export default function DocCliMigratePage() {
  return (
    <div className="max-w-3xl space-y-6">
      <Badge variant="accent">CLI Reference</Badge>
      <h1 className="text-3xl font-semibold tracking-tight">orbit migrate</h1>
      <CodeBlock
        language="bash"
        title="Usage"
        code={`orbit migrate check [path]\norbit migrate plan [path] --to pnpm\norbit migrate stage <planId>\norbit migrate show <planId>\norbit migrate diff <planId>\norbit migrate apply <planId> --confirm <planId>\norbit migrate rollback <migrationId>\norbit migrate history`}
      />
    </div>
  );
}
