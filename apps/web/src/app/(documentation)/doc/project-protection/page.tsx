import { Badge, CodeBlock } from "@orbit/ui";

export const metadata = { title: "Project Protection & Safety Rules" };

export default function DocProjectProtectionPage() {
  return (
    <div className="max-w-3xl space-y-6">
      <div className="space-y-2">
        <Badge variant="success">Defense in Depth</Badge>
        <h1 className="text-3xl font-semibold tracking-tight">
          Project Protection &amp; Safety Rules
        </h1>
        <p className="text-sm text-[var(--orbit-fg-muted)] leading-relaxed">
          Orbit enforces mandatory path containment, protected-file exclusions, symlink and junction
          non-traversal, and explicit user protection scopes before any cleanup plan can include a
          directory.
        </p>
      </div>
      <ul className="list-disc space-y-1.5 pl-5 text-sm text-[var(--orbit-fg-muted)]">
        <li>
          Protected project directories: `src`, `app`, `pages`, `lib`, `public`, `prisma`,
          `supabase`, `.git`, `.github`, `.vscode`.
        </li>
        <li>
          Protected manifests &amp; secrets: `package.json`, all lockfiles, `.env*`, TLS/key files,
          SQLite/database files.
        </li>
        <li>
          Global package stores (`.pnpm-store`, `.npm`, Yarn/Bun global caches) are Category D and
          never targeted by cleanup.
        </li>
        <li>
          System roots, home directories, `%LOCALAPPDATA%`, symlinks, and NTFS junctions are
          unconditionally refused.
        </li>
        <li>
          Note: files named `src` inside third-party packages under `node_modules/&lt;pkg&gt;/src`
          remain scoped inside `node_modules`, never project `src/`.
        </li>
      </ul>
      <CodeBlock
        language="bash"
        title="Protect and list protected projects"
        code={`orbit protect ./apps/web --scope full-project --reason "Production release branch"\norbit protected list\norbit unprotect ./apps/web`}
      />
    </div>
  );
}
