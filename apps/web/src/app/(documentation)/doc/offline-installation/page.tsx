import { Badge, CodeBlock } from "@orbit/ui";

export const metadata = { title: "Offline Installation Readiness" };

export default function DocOfflineInstallationPage() {
  return (
    <div className="max-w-3xl space-y-6">
      <div className="space-y-2">
        <Badge variant="accent">Offline Intelligence</Badge>
        <h1 className="text-3xl font-semibold tracking-tight">Offline Installation Readiness</h1>
        <p className="text-sm text-[var(--orbit-fg-muted)] leading-relaxed">
          Orbit distinguishes merely seeing a pnpm store directory (<code>CACHE_PRESENT</code>) from
          actually confirming deterministic offline installation inside isolation (
          <code>OFFLINE_INSTALL_VERIFIED</code>).
        </p>
      </div>
      <p className="text-sm text-[var(--orbit-fg-muted)]">
        Offline verification never falls back silently to online registry fetches, and flags
        lifecycle scripts that may trigger network downloads when executed.
      </p>
      <CodeBlock
        language="bash"
        title="Check and verify offline readiness"
        code={`orbit offline check .\norbit offline verify .\norbit install . --offline`}
      />
    </div>
  );
}
