import { CodeBlock } from "@orbit/ui";

export const metadata = {
  title: "orbit github CLI",
};

export default function DocCliGitHubPage() {
  return (
    <article className="space-y-6">
      <h1 className="text-3xl font-semibold tracking-tight">orbit github CLI Reference</h1>
      <p className="text-sm leading-6 text-[var(--orbit-fg-muted)]">
        All local Orbit CLI commands work completely offline. GitHub commands are optional,
        read-only, and never accept private keys or browser tokens via command arguments.
      </p>
      <CodeBlock
        title="Available orbit github commands"
        language="powershell"
        code={`orbit github status --json\norbit github connect\norbit github installations\norbit github repos --private\norbit github repo owner/repository\norbit github branches owner/repository\norbit github commits owner/repository --branch main\norbit github analyze owner/repository\norbit github import owner/repository --dry-run\norbit github import owner/repository\norbit github sync <project-id>\norbit github disconnect`}
      />
    </article>
  );
}
