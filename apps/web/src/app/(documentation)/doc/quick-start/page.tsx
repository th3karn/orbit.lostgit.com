import { Badge, CodeBlock } from "@orbit/ui";

export const metadata = {
  title: "Quick Start",
};

export default function DocQuickStartPage() {
  return (
    <div className="max-w-3xl space-y-6">
      <div className="space-y-2">
        <Badge variant="success">Available</Badge>
        <h1 className="text-3xl font-semibold tracking-tight">Quick Start</h1>
        <p className="text-sm text-[var(--orbit-fg-muted)] leading-relaxed">
          Verify your local toolchain and produce a baseline read-only inventory across your
          projects in under a minute.
        </p>
      </div>

      <CodeBlock
        language="powershell"
        title="1. Check environment and filesystem support"
        code={`pnpm orbit doctor`}
      />

      <CodeBlock
        language="powershell"
        title="2. Scan a local workspace folder (read-only)"
        code={`pnpm orbit scan "D:\\Projects" --depth 5`}
      />

      <CodeBlock
        language="powershell"
        title="3. Export valid JSON report for automation"
        code={`pnpm orbit scan "D:\\Projects" --json > orbit-report.json`}
      />
    </div>
  );
}
