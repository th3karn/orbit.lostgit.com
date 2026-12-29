import { Badge } from "@orbit/ui";

export const metadata = { title: "Supported Package Managers" };

export default function DocPackageManagersPage() {
  return (
    <div className="max-w-3xl space-y-6">
      <div className="space-y-2">
        <Badge variant="accent">Compatibility</Badge>
        <h1 className="text-3xl font-semibold tracking-tight">Supported Package Managers</h1>
        <p className="text-sm text-[var(--orbit-fg-muted)] leading-relaxed">
          Orbit delegates resolution, registry fetches, integrity verification, and linking to
          trusted global package managers invoked directly via <code>shell: false</code> without
          project-local <code>./node_modules/.bin</code> fallback.
        </p>
      </div>
      <ul className="list-disc space-y-1.5 pl-5 text-sm text-[var(--orbit-fg-muted)]">
        <li>
          <strong>pnpm:</strong> Primary shared content-addressable store backend and migration
          target.
        </li>
        <li>
          <strong>npm:</strong> Preserved during <code>orbit install</code>; supported source for
          staged <code>npm -&gt; pnpm</code> migration.
        </li>
        <li>
          <strong>Yarn Classic / Modern:</strong> Detection, PnP awareness, and locked restore
          planning; migration marked <code>MANUAL_REVIEW_REQUIRED</code>.
        </li>
        <li>
          <strong>Bun:</strong> Detection and restore planning; automated migration unsupported in
          Phase 04.
        </li>
      </ul>
    </div>
  );
}
