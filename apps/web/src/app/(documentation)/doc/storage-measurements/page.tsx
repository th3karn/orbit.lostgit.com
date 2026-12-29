import { Badge } from "@orbit/ui";

export const metadata = {
  title: "Storage Measurements",
};

export default function DocStorageMeasurementsPage() {
  return (
    <div className="max-w-3xl space-y-6">
      <div className="space-y-2">
        <Badge variant="accent">Precision Accounting</Badge>
        <h1 className="text-3xl font-semibold tracking-tight">The Seven Storage Measurements</h1>
        <p className="text-sm text-[var(--orbit-fg-muted)] leading-relaxed">
          Every machine-readable Orbit Phase 02 metric includes lossless base-10 byte strings,
          explicit `MeasurementQuality` status, method identifiers, and platform limitations.
        </p>
      </div>

      <ol className="list-decimal space-y-2 pl-5 text-sm text-[var(--orbit-fg-muted)]">
        <li>
          <strong className="text-[var(--orbit-fg)]">Logical Storage:</strong> Sum of file byte
          lengths across target directories.
        </li>
        <li>
          <strong className="text-[var(--orbit-fg)]">Unique Identity Storage:</strong> File byte
          lengths counted once per unique `(volumeId, fileId)`.
        </li>
        <li>
          <strong className="text-[var(--orbit-fg)]">Allocated Storage:</strong> Filesystem-reported
          block allocation when supported (`unavailable` via standard Node stat on Windows).
        </li>
        <li>
          <strong className="text-[var(--orbit-fg)]">Shared Identity Storage:</strong> Bytes backed
          by hard-linked entries or store references.
        </li>
        <li>
          <strong className="text-[var(--orbit-fg)]">Duplicate Content Storage:</strong> Redundant
          byte-identical content stored under distinct file identities.
        </li>
        <li>
          <strong className="text-[var(--orbit-fg)]">Estimated Optimization Opportunity:</strong>{" "}
          Overlap-adjusted opportunity after deducting shared budgets.
        </li>
        <li>
          <strong className="text-[var(--orbit-fg)]">Confirmed Recovered Storage:</strong>{" "}
          Explicitly reports `unavailable` (`null`) in Phase 02 because zero destructive cleanup
          operations are executed.
        </li>
      </ol>
    </div>
  );
}
