import { Badge } from "@orbit/ui";

export const metadata = { title: "npm to pnpm Migration" };

export default function DocMigrationNpmToPnpmPage() {
  return (
    <div className="max-w-3xl space-y-6">
      <div className="space-y-2">
        <Badge variant="accent">Primary Path</Badge>
        <h1 className="text-3xl font-semibold tracking-tight">npm to pnpm Migration</h1>
        <p className="text-sm text-[var(--orbit-fg-muted)] leading-relaxed">
          Orbit never runs <code>pnpm import</code> directly inside your source project during
          planning or staging. It copies only approved non-secret files (<code>package.json</code>{" "}
          and <code>package-lock.json</code>) into an Orbit-owned staging folder, converts the
          lockfile, compares semantic dependency graphs, and awaits explicit confirmation before
          applying changes to your real project location.
        </p>
      </div>
      <ul className="list-disc space-y-1.5 pl-5 text-sm text-[var(--orbit-fg-muted)]">
        <li>
          Excludes <code>.env*</code>, credentials, and existing <code>node_modules</code> from
          staging.
        </li>
        <li>
          Blocks direct application when critical dependency graph differences are unresolved unless
          explicitly acknowledged.
        </li>
        <li>
          Performs a fresh real-location{" "}
          <code>pnpm install --frozen-lockfile --ignore-scripts --ignore-pnpmfile</code> rather than
          moving staged <code>node_modules</code>.
        </li>
      </ul>
    </div>
  );
}
