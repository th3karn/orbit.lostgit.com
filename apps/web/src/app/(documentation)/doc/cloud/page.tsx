import { Badge } from "@orbit/ui";

export const metadata = {
  title: "Cloud Documentation",
};

export default function DocCloudPage() {
  return (
    <div className="max-w-3xl space-y-6">
      <div className="space-y-2">
        <Badge variant="neutral">Planned Phases 8–12</Badge>
        <h1 className="text-3xl font-semibold tracking-tight">Orbit Cloud</h1>
        <p className="text-sm text-[var(--orbit-fg-muted)] leading-relaxed">
          Orbit Cloud will provide isolated browser-accessible workspaces with shared dependency
          caching, GitHub App repository imports, and live preview URLs.
        </p>
      </div>

      <div className="rounded-lg border border-[var(--orbit-border)] bg-[var(--orbit-surface)] p-5 space-y-3 text-sm text-[var(--orbit-fg-muted)]">
        <h2 className="text-base font-semibold text-[var(--orbit-fg)]">
          Execution Isolation Principle
        </h2>
        <p>
          User repository code and package installations will never execute inside the Next.js web
          server request handlers. All future remote workspace operations will run in dedicated
          sandboxed worker containers outside the control-plane web application.
        </p>
      </div>
    </div>
  );
}
