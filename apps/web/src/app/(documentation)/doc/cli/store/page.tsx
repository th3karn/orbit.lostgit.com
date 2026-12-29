import { Badge, CodeBlock } from "@orbit/ui";

export const metadata = { title: "CLI: orbit store" };

export default function DocCliStorePage() {
  return (
    <div className="max-w-3xl space-y-6">
      <Badge variant="accent">CLI Reference</Badge>
      <h1 className="text-3xl font-semibold tracking-tight">orbit store</h1>
      <CodeBlock
        language="bash"
        title="Usage"
        code={`orbit store list [path]\norbit store path [path]\norbit store status [path]\norbit store usage [path]\norbit store projects [path]\norbit store capabilities [path]\norbit store doctor [path]`}
      />
    </div>
  );
}
