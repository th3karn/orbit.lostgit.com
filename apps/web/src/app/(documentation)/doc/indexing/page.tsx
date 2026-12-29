import { Badge, CodeBlock } from "@orbit/ui";

export const metadata = {
  title: "SQLite Indexing & History",
};

export default function DocIndexingPage() {
  return (
    <div className="max-w-3xl space-y-6">
      <div className="space-y-2">
        <Badge variant="accent">Local Index</Badge>
        <h1 className="text-3xl font-semibold tracking-tight">
          SQLite Indexing &amp; Snapshot History
        </h1>
        <p className="text-sm text-[var(--orbit-fg-muted)] leading-relaxed">
          Orbit stores incremental hash caches, tracked identities, and snapshot history inside its
          dedicated application data directory (`%LOCALAPPDATA%\\LostGit\\Orbit\\index.db` on
          Windows, XDG/Application Support on POSIX)—never polluting user repositories.
        </p>
      </div>

      <section className="space-y-2 text-sm text-[var(--orbit-fg-muted)]">
        <h2 className="text-lg font-semibold text-[var(--orbit-fg)]">
          Driver &amp; Integrity Guarantees
        </h2>
        <p>
          Orbit uses Node&apos;s built-in `node:sqlite` (`DatabaseSync`) with WAL mode when
          available, falling back cleanly to WebAssembly `sql.js` with atomic writes and running
          `PRAGMA integrity_check(1)` without silently deleting corrupted index files.
        </p>
      </section>

      <CodeBlock
        language="bash"
        title="Manage local index & compare snapshots"
        code={`pnpm orbit index status\npnpm orbit index stats\npnpm orbit index rebuild\npnpm orbit history .\npnpm orbit history --compare snap_a,snap_b`}
      />
    </div>
  );
}
