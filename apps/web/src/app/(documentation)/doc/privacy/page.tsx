import { Badge } from "@orbit/ui";

export const metadata = {
  title: "Privacy & Safety Guarantees",
};

export default function DocPrivacyPage() {
  return (
    <div className="max-w-3xl space-y-6">
      <div className="space-y-2">
        <Badge variant="success">Read-Only Boundaries</Badge>
        <h1 className="text-3xl font-semibold tracking-tight">Privacy &amp; Safety Architecture</h1>
        <p className="text-sm text-[var(--orbit-fg-muted)] leading-relaxed">
          Phase 02 is architected to analyze complex developer workstations safely without risking
          secret exposure, dependency corruption, or unexpected deletions.
        </p>
      </div>

      <ul className="list-disc space-y-2 pl-5 text-sm text-[var(--orbit-fg-muted)]">
        <li>
          <strong>Zero mutations in discovered projects:</strong> No files or dependencies are
          deleted, edited, or hard-link replaced during Phase 02.
        </li>
        <li>
          <strong>No script execution:</strong> Manifests and lockfiles are parsed as data only;
          `.pnp.cjs`, `package.json` scripts, and local binaries are never run.
        </li>
        <li>
          <strong>Secret exclusions:</strong> `.env*`, PEM/key files, SSH credentials, and git
          internals are excluded from default duplicate content hashing.
        </li>
        <li>
          <strong>Symlink &amp; junction protection:</strong> Discovery, package analysis, hashing,
          and report writing refuse symlink targets by default.
        </li>
        <li>
          <strong>Offline-first browser viewer:</strong> Imported JSON reports are validated and
          visualized locally in browser memory with zero uploads.
        </li>
      </ul>
    </div>
  );
}
