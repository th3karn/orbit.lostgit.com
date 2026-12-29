import { Badge, CodeBlock } from "@orbit/ui";

export const metadata = { title: "Shared Dependencies" };

export default function DocSharedDependenciesPage() {
  return (
    <div className="max-w-3xl space-y-6">
      <div className="space-y-2">
        <Badge variant="accent">Phase 04 Engine</Badge>
        <h1 className="text-3xl font-semibold tracking-tight">Shared Dependency Storage</h1>
        <p className="text-sm text-[var(--orbit-fg-muted)] leading-relaxed">
          Orbit uses <code>pnpm</code> as its initial content-addressable storage backend so
          multiple independent projects on the same filesystem volume can reuse identical package
          files via hard links, clones, or copy fallback depending on OS capabilities.
        </p>
      </div>
      <ul className="list-disc space-y-1.5 pl-5 text-sm text-[var(--orbit-fg-muted)]">
        <li>
          <code>node_modules</code> remains visible in each project for standard Node.js module
          resolution and isolated peer dependency graphs.
        </li>
        <li>
          Logical folder sizes do not equal physical disk consumption when hard links are shared
          across projects and the store.
        </li>
        <li>
          Different package versions (for example React 18 and React 19) remain isolated per project
          manifest and lockfile.
        </li>
        <li>Orbit never mutates shared package files in place or deletes stores automatically.</li>
      </ul>
      <CodeBlock
        language="bash"
        title="Inspect dependency sharing across projects"
        code={`orbit store path .\norbit store capabilities .\norbit sharing .`}
      />
    </div>
  );
}
