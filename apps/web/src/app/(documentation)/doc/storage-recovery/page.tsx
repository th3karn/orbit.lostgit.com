import { Badge } from "@orbit/ui";

export const metadata = { title: "Storage Recovery Accounting" };

export default function DocStorageRecoveryPage() {
  return (
    <div className="max-w-3xl space-y-6">
      <div className="space-y-2">
        <Badge variant="accent">Measurement #7</Badge>
        <h1 className="text-3xl font-semibold tracking-tight">Storage Recovery Accounting</h1>
        <p className="text-sm text-[var(--orbit-fg-muted)] leading-relaxed">
          Orbit strictly distinguishes logical bytes removed from a project tree, quarantined bytes
          remaining on the same filesystem volume, permanently purged bytes, volume free-space
          deltas, and confirmed attributable recovery.
        </p>
      </div>
      <ul className="list-disc space-y-2 pl-5 text-sm text-[var(--orbit-fg-muted)]">
        <li>
          <strong className="text-[var(--orbit-fg)]">Same-volume quarantine:</strong> Atomic
          directory renames preserve recoverability and therefore claim <code>0 B</code> of physical
          space reclaimed while quarantined.
        </li>
        <li>
          <strong className="text-[var(--orbit-fg)]">Permanent purge:</strong> Removes quarantined
          or approved directories without following symlinks and records logical bytes removed.
        </li>
        <li>
          <strong className="text-[var(--orbit-fg)]">Volume free-space delta:</strong> Sampled
          before and after via `fs.statfs`. Because background OS activity, hard links, sparse
          allocations, or CoW clones can skew total disk free space, Orbit records{" "}
          <code>confirmedAttributableRecoveryBytes: null</code> with explicit limitations rather
          than exaggerating verified physical recovery.
        </li>
      </ul>
    </div>
  );
}
