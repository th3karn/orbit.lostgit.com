import { Badge } from "@orbit/ui";

export const metadata = {
  title: "Architecture",
};

export default function DocArchitecturePage() {
  return (
    <div className="max-w-3xl space-y-6">
      <div className="space-y-2">
        <Badge variant="accent">System Design</Badge>
        <h1 className="text-3xl font-semibold tracking-tight">Architecture & Storage Model</h1>
        <p className="text-sm text-[var(--orbit-fg-muted)] leading-relaxed">
          Orbit separates user interfaces (`apps/web`, `apps/cli`, `apps/desktop`) from shared
          domain engines (`packages/core`, `packages/scanner`, `packages/storage`,
          `packages/dependencies`, `packages/cache`) and native Rust crate boundaries (`crates/*`).
        </p>
      </div>

      <div className="space-y-3 text-sm text-[var(--orbit-fg-muted)] leading-relaxed">
        <h2 className="text-lg font-semibold text-[var(--orbit-fg)]">Storage Accounting Rules</h2>
        <p>
          Summed logical directory sizes do not equal physical disk consumption when hard links or
          copy-on-write clones are present. Orbit tracks `dev:ino` filesystem identities where
          available to compute unique content estimates and explicitly reports `unavailable` when
          allocated disk blocks cannot be queried by Node.js on Windows.
        </p>
      </div>
    </div>
  );
}
