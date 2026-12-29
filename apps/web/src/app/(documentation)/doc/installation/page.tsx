import { Badge, CodeBlock } from "@orbit/ui";

export const metadata = {
  title: "Installation",
};

export default function DocInstallationPage() {
  return (
    <div className="max-w-3xl space-y-6">
      <div className="space-y-2">
        <Badge variant="success">Available Now</Badge>
        <h1 className="text-3xl font-semibold tracking-tight">Installation</h1>
        <p className="text-sm text-[var(--orbit-fg-muted)] leading-relaxed">
          Orbit uses a single pnpm + Turborepo monorepo. Install dependencies once at the root and
          build the CLI without needing Rust or desktop system libraries.
        </p>
      </div>

      <div className="space-y-3">
        <h2 className="text-lg font-semibold">Prerequisites</h2>
        <ul className="space-y-1.5 text-sm text-[var(--orbit-fg-muted)]">
          <li>• Node.js LTS (&gt;= 20.18.0)</li>
          <li>• pnpm (&gt;= 10.0.0)</li>
          <li>• Optional for native/desktop work: Rust + Cargo and Tauri 2 OS prerequisites</li>
        </ul>
      </div>

      <div className="space-y-3">
        <h2 className="text-lg font-semibold">Setup and Run CLI</h2>
        <CodeBlock
          language="powershell"
          title="Install and verify local CLI"
          code={`pnpm install\npnpm build:cli\npnpm orbit doctor\npnpm orbit scan "."`}
        />
      </div>
    </div>
  );
}
