import { Badge, CodeBlock } from "@orbit/ui";

export const metadata = { title: "Installation Strategies" };

export default function DocInstallationStrategiesPage() {
  return (
    <div className="max-w-3xl space-y-6">
      <div className="space-y-2">
        <Badge variant="accent">Unified Installer</Badge>
        <h1 className="text-3xl font-semibold tracking-tight">Installation Strategies</h1>
        <p className="text-sm text-[var(--orbit-fg-muted)] leading-relaxed">
          <code>orbit install</code> preserves every project&apos;s existing package manager unless
          you run an explicit migration workflow. Untrusted lifecycle scripts and{" "}
          <code>.pnpmfile.cjs</code> hooks remain disabled by default.
        </p>
      </div>
      <ul className="list-disc space-y-1.5 pl-5 text-sm text-[var(--orbit-fg-muted)]">
        <li>
          <code>PRESERVE_EXISTING_MANAGER</code> — Keeps npm, Yarn, or Bun projects on their
          declared manager.
        </li>
        <li>
          <code>PNPM_FROZEN_INSTALL</code> / <code>PNPM_SHARED_STORE</code> — Reuses the effective
          pnpm store safely.
        </li>
        <li>
          <code>PNPM_OFFLINE</code> — Installs strictly offline with zero silent fallback to online
          registries.
        </li>
        <li>
          <code>UNSUPPORTED</code> — Explicitly surfaces unknown or missing toolchains.
        </li>
      </ul>
      <CodeBlock
        language="bash"
        title="Preview or execute installation"
        code={`orbit install . --dry-run\norbit install . --frozen\norbit install . --offline`}
      />
    </div>
  );
}
