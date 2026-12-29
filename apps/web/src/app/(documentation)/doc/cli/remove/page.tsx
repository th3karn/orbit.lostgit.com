import { Badge, CodeBlock } from "@orbit/ui";

export const metadata = { title: "CLI: orbit remove" };

export default function DocCliRemovePage() {
  return (
    <div className="max-w-3xl space-y-6">
      <Badge variant="accent">CLI Reference</Badge>
      <h1 className="text-3xl font-semibold tracking-tight">orbit remove</h1>
      <CodeBlock
        language="bash"
        title="Usage"
        code={`orbit remove express --dry-run\norbit remove express --path .`}
      />
    </div>
  );
}
