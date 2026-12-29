import { Badge, CodeBlock } from "@orbit/ui";

export const metadata = { title: "Project Hibernation" };

export default function DocHibernationPage() {
  return (
    <div className="max-w-3xl space-y-6">
      <div className="space-y-2">
        <Badge variant="accent">Lifecycle Engine</Badge>
        <h1 className="text-3xl font-semibold tracking-tight">
          Project Hibernation (`orbit sleep`)
        </h1>
        <p className="text-sm text-[var(--orbit-fg-muted)] leading-relaxed">
          Hibernation preserves source code, manifests, lockfiles, `.env*`, Git history, and
          databases while isolating or removing selected dependencies (`node_modules`) and caches.
        </p>
      </div>
      <ul className="list-disc space-y-1.5 pl-5 text-sm text-[var(--orbit-fg-muted)]">
        <li>Supported modes: `DEPENDENCIES_ONLY`, `CACHES_ONLY`, `STANDARD`, `CUSTOM`.</li>
        <li>
          Writes a secret-free restoration manifest in Orbit AppData before modifying project
          directories.
        </li>
        <li>
          Requires explicit workspace acknowledgement before hibernating a monorepo root with member
          packages.
        </li>
      </ul>
      <CodeBlock
        language="bash"
        title="Preview and hibernate a project"
        code={`orbit sleep ./my-project --dry-run\norbit plan apply <plan-id> --confirm <plan-id>`}
      />
    </div>
  );
}
