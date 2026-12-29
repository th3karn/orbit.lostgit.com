export const metadata = {
  title: "Distributed Build Caching",
};

export default function DocCloudCachingPage() {
  return (
    <article className="space-y-6">
      <h1 className="text-3xl font-semibold tracking-tight">Three-Layer Build Caching</h1>
      <ul className="space-y-3 text-sm text-[var(--orbit-fg-muted)]">
        <li>
          <strong>L1 — Dependency Cache:</strong> Reuses compatible verified packages scoped by
          registry and tenant. Never counted as a skipped compilation.
        </li>
        <li>
          <strong>L2 — Framework Cache:</strong> Reuses intermediate compiler state (e.g.,{" "}
          <code>.next/cache</code>, <code>node_modules/.vite</code>). The framework build still
          runs.
        </li>
        <li>
          <strong>L3 — Verified Task Output Cache:</strong> Restores complete declared outputs when
          canonical SHA-256 input digests match (source, deletions, lockfile, config, public{" "}
          <code>NEXT_PUBLIC_*</code> / <code>VITE_*</code> env, runtime ABI, patches, upstream
          fingerprints). Secret-bearing builds and untrusted forks are excluded by default.
        </li>
      </ul>
    </article>
  );
}
