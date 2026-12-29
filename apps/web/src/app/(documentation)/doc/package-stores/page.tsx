import { Badge, CodeBlock } from "@orbit/ui";

export const metadata = { title: "Package Stores & Multi-Volume" };

export default function DocPackageStoresPage() {
  return (
    <div className="max-w-3xl space-y-6">
      <div className="space-y-2">
        <Badge variant="accent">Multi-Volume</Badge>
        <h1 className="text-3xl font-semibold tracking-tight">
          Package Stores &amp; Multi-Volume Support
        </h1>
        <p className="text-sm text-[var(--orbit-fg-muted)] leading-relaxed">
          Hard links only work inside the same filesystem volume. Orbit compares project and store
          volume identifiers (never physical disk hardware labels) and reports cross-volume copy
          fallback warnings explicitly.
        </p>
      </div>
      <ul className="list-disc space-y-1.5 pl-5 text-sm text-[var(--orbit-fg-muted)]">
        <li>
          Uses documented <code>pnpm store path</code> and <code>pnpm store status</code> commands.
        </li>
        <li>
          Never forces a single store on <code>C:</code> for projects residing on <code>D:</code> or{" "}
          <code>E:</code>.
        </li>
        <li>Never assigns the entire shared store size to every associated project.</li>
        <li>Automatic store pruning is intentionally disabled in Phase 04.</li>
      </ul>
      <CodeBlock
        language="bash"
        title="Read-only store diagnostics"
        code={`orbit store list .\norbit store status .\norbit store usage .\norbit store doctor .`}
      />
    </div>
  );
}
