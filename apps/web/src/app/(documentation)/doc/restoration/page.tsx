import { Badge, CodeBlock } from "@orbit/ui";

export const metadata = { title: "Dependency Restoration" };

export default function DocRestorationPage() {
  return (
    <div className="max-w-3xl space-y-6">
      <div className="space-y-2">
        <Badge variant="accent">Restoration &amp; Wake</Badge>
        <h1 className="text-3xl font-semibold tracking-tight">
          Dependency Restoration (`wake` &amp; `dev`)
        </h1>
        <p className="text-sm text-[var(--orbit-fg-muted)] leading-relaxed">
          Orbit restores hibernated projects either atomically from same-volume quarantine or via
          locked package manager reinstall (`npm ci`, `pnpm install --frozen-lockfile`, `yarn
          install --frozen-lockfile` / `--immutable`, `bun install --frozen-lockfile`).
        </p>
      </div>
      <ul className="list-disc space-y-1.5 pl-5 text-sm text-[var(--orbit-fg-muted)]">
        <li>
          Offline restoration never falls back silently to network installs; registry availability
          cannot be guaranteed solely from lockfiles.
        </li>
        <li>
          Disables install lifecycle scripts (`--ignore-scripts` / `YARN_ENABLE_SCRIPTS=0`) unless
          `--trust-scripts` is passed explicitly.
        </li>
        <li>
          Verifies lockfile fingerprints haven&apos;t changed and refuses running `npm ci` over an
          existing `node_modules`.
        </li>
      </ul>
      <CodeBlock
        language="bash"
        title="Verify, wake, or run trusted dev"
        code={`orbit wake ./my-project --verify\norbit wake ./my-project --from-quarantine\norbit dev ./my-project --dry-run`}
      />
    </div>
  );
}
