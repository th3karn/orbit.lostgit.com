export const metadata = {
  title: "Repository Import",
};

export default function DocGitHubImportPage() {
  return (
    <article className="space-y-6">
      <h1 className="text-3xl font-semibold tracking-tight">Metadata-Only Repository Import</h1>
      <p className="text-sm leading-6 text-[var(--orbit-fg-muted)]">
        Phase 09 imports authorized repository metadata, resolved immutable commit SHAs, static
        framework detection, monorepo configuration, and runtime requirements into Orbit without
        cloning private source trees onto Next.js servers or executing any scripts. Isolated cloud
        workspace provisioning begins in Phase 10.
      </p>
    </article>
  );
}
