import { Badge, CodeBlock } from "@orbit/ui";

export const metadata = {
  title: "Storage Analysis",
};

export default function DocStorageAnalysisPage() {
  return (
    <div className="max-w-3xl space-y-6">
      <div className="space-y-2">
        <Badge variant="accent">Phase 02 Engine</Badge>
        <h1 className="text-3xl font-semibold tracking-tight">Advanced Storage Analysis</h1>
        <p className="text-sm text-[var(--orbit-fg-muted)] leading-relaxed">
          Orbit tracks volume and file identities (`volumeId:fileId`) across scanned projects so
          hard-linked files inside pnpm stores or workspace packages are never miscounted as wasted
          duplicates.
        </p>
      </div>

      <section className="space-y-2 text-sm text-[var(--orbit-fg-muted)]">
        <h2 className="text-lg font-semibold text-[var(--orbit-fg)]">
          Supported Targets &amp; Stores
        </h2>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            Dependencies: `node_modules` (npm flat/nested, pnpm `.pnpm` virtual stores, Yarn, Bun)
          </li>
          <li>
            Framework &amp; bundler caches: `.next`, `.turbo`, `.vite`, `.cache`, `.parcel-cache`,
            `coverage`
          </li>
          <li>Build outputs: `dist`, `build`</li>
          <li>
            Store recognition (read-only): `.pnpm-store`, `.pnpm`, npm `_cacache`, Yarn &amp; Bun
            caches
          </li>
        </ul>
      </section>

      <CodeBlock
        language="bash"
        title="Inspect project storage & stores"
        code={`pnpm orbit storage . --verbose\npnpm orbit analyze . --mode standard`}
      />
    </div>
  );
}
