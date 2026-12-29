import { CodeBlock } from "@orbit/ui";

export const metadata = {
  title: "orbit workspace CLI",
};

export default function DocCliWorkspacePage() {
  return (
    <article className="space-y-6">
      <h1 className="text-3xl font-semibold tracking-tight">orbit workspace &amp; cloud CLI</h1>
      <p className="text-sm text-[var(--orbit-fg-muted)]">
        Inspect approved templates, development resource profiles, and cloud control-plane status.
        Unrelated local Orbit commands remain 100% offline-capable.
      </p>
      <CodeBlock
        title="Cloud & Workspace Commands"
        language="powershell"
        code={`orbit runtime templates\norbit runtime profiles\norbit cloud status\norbit cloud doctor\norbit workspace list\norbit workspace create --dry-run\norbit workspace start <workspace-id>\norbit workspace stop <workspace-id>\norbit workspace sleep <workspace-id>\norbit workspace resume <workspace-id>`}
      />
    </article>
  );
}
