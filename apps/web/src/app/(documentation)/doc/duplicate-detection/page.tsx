import { Badge, CodeBlock } from "@orbit/ui";

export const metadata = {
  title: "Duplicate Detection",
};

export default function DocDuplicateDetectionPage() {
  return (
    <div className="max-w-3xl space-y-6">
      <div className="space-y-2">
        <Badge variant="accent">Phase 02 Pipeline</Badge>
        <h1 className="text-3xl font-semibold tracking-tight">
          Duplicate File &amp; Package Detection
        </h1>
        <p className="text-sm text-[var(--orbit-fg-muted)] leading-relaxed">
          Orbit uses a 7-stage read-only pipeline for files and package boundary analysis with
          explicit verification labels (`size-candidate`, `hash-matched`, `byte-verified`).
        </p>
      </div>

      <section className="space-y-2 text-sm text-[var(--orbit-fg-muted)]">
        <h2 className="text-lg font-semibold text-[var(--orbit-fg)]">Analysis Modes</h2>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <strong>quick</strong>: Metadata + identity filtering + byte size grouping (no full
            hashes).
          </li>
          <li>
            <strong>standard</strong> (default): Pre-filter sampling on large files + streaming
            SHA-256 hashing + pre/post stability checks.
          </li>
          <li>
            <strong>deep</strong>: Full streaming SHA-256 followed by streaming byte-for-byte
            comparison for confirmed `byte-verified` groups.
          </li>
        </ul>
      </section>

      <section className="space-y-2 text-sm text-[var(--orbit-fg-muted)]">
        <h2 className="text-lg font-semibold text-[var(--orbit-fg)]">
          Package Content Mismatch Guards
        </h2>
        <p>
          Two installed copies of `name@version` are never assumed byte-identical automatically;
          Orbit hashes non-nested package contents and explicitly flags mismatches
          (`hasContentMismatch`) or Yarn Plug&apos;n&apos;Play projects (without executing
          `.pnp.cjs`).
        </p>
      </section>

      <CodeBlock
        language="bash"
        title="Run deep byte-verified duplicate check"
        code={`pnpm orbit duplicates . --mode deep --min-size 4096`}
      />
    </div>
  );
}
