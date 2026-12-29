import { Badge, CodeBlock } from "@orbit/ui";

export const metadata = {
  title: "Contributing",
};

export default function DocContributingPage() {
  return (
    <div className="max-w-3xl space-y-6">
      <div className="space-y-2">
        <Badge variant="success">Available</Badge>
        <h1 className="text-3xl font-semibold tracking-tight">Contributing</h1>
        <p className="text-sm text-[var(--orbit-fg-muted)] leading-relaxed">
          Orbit is developed as an open-source monorepo. All filesystem tests must create isolated
          temporary fixtures in `os.tmpdir()` and clean them up after each run.
        </p>
      </div>

      <CodeBlock
        language="bash"
        title="Run portable quality verification"
        code={`pnpm format:check\npnpm lint\npnpm typecheck\npnpm test`}
      />

      <p className="text-sm text-[var(--orbit-fg-muted)]">
        Final license selection (`Apache-2.0` vs `AGPL-3.0`) is pending owner confirmation before
        public release.
      </p>
    </div>
  );
}
