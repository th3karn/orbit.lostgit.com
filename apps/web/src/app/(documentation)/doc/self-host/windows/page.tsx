import { Badge, CodeBlock } from "@orbit/ui";

export const metadata = {
  title: "Windows Self-Host Setup",
};

export default function DocSelfHostWindowsPage() {
  return (
    <article className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">Windows Self-Host Setup</h1>
        <Badge variant="warning">CLI Verified / Docker Desktop Pending</Badge>
      </div>
      <p className="text-sm leading-6 text-[var(--orbit-fg-muted)]">
        Local development on Windows binds all published endpoints strictly to{" "}
        <code>127.0.0.1</code> using <code>docker-compose.local.yml</code> and{" "}
        <code>Caddyfile.local</code>. The operator CLI uses argument arrays so paths with spaces
        (e.g. <code>C:\Users\First Last\...</code>) and CRLF checkouts work safely.
      </p>
      <CodeBlock
        title="Windows PowerShell"
        language="powershell"
        code={`pnpm selfhost:init -- --mode local-dev
pnpm selfhost:doctor
pnpm selfhost:up`}
      />
      <ul className="list-disc space-y-1.5 pl-5 text-sm text-[var(--orbit-fg-muted)]">
        <li>Enable Docker Desktop with the WSL2 backend for Linux containers.</li>
        <li>Keep repository and volumes on the same local NTFS/WSL2 filesystem for reliability.</li>
        <li>
          If Docker is absent, <code>pnpm selfhost:doctor</code> reports{" "}
          <code>[BLOCKED] runtime.docker</code> and <code>pnpm selfhost:up</code> exits non-zero
          without touching existing files.
        </li>
      </ul>
    </article>
  );
}
