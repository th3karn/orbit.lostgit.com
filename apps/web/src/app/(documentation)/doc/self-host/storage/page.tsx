import { Badge } from "@orbit/ui";

export const metadata = {
  title: "Self-Host Storage & Caching",
};

export default function DocSelfHostStoragePage() {
  return (
    <article className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">Storage &amp; Caching</h1>
        <Badge variant="success">Engine Tested</Badge>
      </div>
      <p className="text-sm leading-6 text-[var(--orbit-fg-muted)]">
        Orbit separates durable user data from rebuildable caches so cache cleanup never destroys
        source code, snapshots, or retained build artifacts.
      </p>
      <div className="overflow-x-auto rounded-lg border border-[var(--orbit-border)]">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-[var(--orbit-border)] bg-[var(--orbit-surface)]">
            <tr>
              <th className="p-2.5 font-medium">Data Class</th>
              <th className="p-2.5 font-medium">Durable</th>
              <th className="p-2.5 font-medium">Included in Backup</th>
              <th className="p-2.5 font-medium">Eviction Policy</th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-b border-[var(--orbit-border)]/60">
              <td className="p-2.5 font-mono">studio-files</td>
              <td className="p-2.5">Yes</td>
              <td className="p-2.5">Yes</td>
              <td className="p-2.5">Never auto-evicted</td>
            </tr>
            <tr className="border-b border-[var(--orbit-border)]/60">
              <td className="p-2.5 font-mono">retained-artifacts</td>
              <td className="p-2.5">Yes</td>
              <td className="p-2.5">Yes</td>
              <td className="p-2.5">Protected while retained</td>
            </tr>
            <tr className="border-b border-[var(--orbit-border)]/60">
              <td className="p-2.5 font-mono">durable-snapshots</td>
              <td className="p-2.5">Yes</td>
              <td className="p-2.5">Yes</td>
              <td className="p-2.5">Policy retention only</td>
            </tr>
            <tr className="border-b border-[var(--orbit-border)]/60">
              <td className="p-2.5 font-mono">dependency-cache</td>
              <td className="p-2.5">No</td>
              <td className="p-2.5">Excluded</td>
              <td className="p-2.5">Budget-evicted (dry-run first)</td>
            </tr>
            <tr>
              <td className="p-2.5 font-mono">build-cache</td>
              <td className="p-2.5">No</td>
              <td className="p-2.5">Excluded</td>
              <td className="p-2.5">Budget-evicted (dry-run first)</td>
            </tr>
          </tbody>
        </table>
      </div>
    </article>
  );
}
