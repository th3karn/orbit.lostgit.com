import Link from "next/link";
import { Badge, Card, CardDescription, CardHeader, CardTitle, CodeBlock } from "@orbit/ui";

export const metadata = {
  title: "Self-Hosting Quickstart",
};

export default function DocSelfHostPage() {
  return (
    <article className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">Self-Hosting Quickstart</h1>
        <Badge variant="warning">Local Engine Verified / Docker Host Pending</Badge>
      </div>
      <p className="text-sm leading-6 text-[var(--orbit-fg-muted)]">
        Deploy Orbit independently using Docker Compose under <code>infra/self-host</code> and the
        cross-platform operator CLI in <code>scripts/self-host/cli.mjs</code>. Local Orbit CLI and
        Desktop features continue to work offline without Docker, cloud registration, or a paid
        account.
      </p>

      <CodeBlock
        title="Guided Operator Workflow"
        language="bash"
        code={`pnpm install --frozen-lockfile
pnpm selfhost:init
pnpm selfhost:doctor
pnpm selfhost:up
pnpm selfhost:status`}
      />

      <Card>
        <CardHeader className="p-4">
          <CardTitle className="text-sm">Service Topology & Security Boundaries</CardTitle>
          <CardDescription className="text-xs leading-5">
            <code>orbit-proxy</code> (Caddy) is the only public ingress. <code>orbit-web</code>,{" "}
            <code>orbit-workspace-agent</code>, <code>orbit-build-worker</code>,{" "}
            <code>supabase-db</code>, and object storage remain on the internal{" "}
            <code>orbit_private</code> bridge network with zero Docker socket mounts.
          </CardDescription>
        </CardHeader>
      </Card>

      <div className="overflow-x-auto rounded-lg border border-[var(--orbit-border)]">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-[var(--orbit-border)] bg-[var(--orbit-surface)]">
            <tr>
              <th className="p-2.5 font-medium">Service</th>
              <th className="p-2.5 font-medium">Port</th>
              <th className="p-2.5 font-medium">Exposure</th>
              <th className="p-2.5 font-medium">Volume</th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-b border-[var(--orbit-border)]/60">
              <td className="p-2.5 font-mono">orbit-proxy</td>
              <td className="p-2.5">80 / 443 (8080 local)</td>
              <td className="p-2.5">Public ingress / loopback</td>
              <td className="p-2.5 font-mono">orbit_proxy_data</td>
            </tr>
            <tr className="border-b border-[var(--orbit-border)]/60">
              <td className="p-2.5 font-mono">orbit-web</td>
              <td className="p-2.5">3000</td>
              <td className="p-2.5">Private (127.0.0.1 in local)</td>
              <td className="p-2.5 font-mono">orbit_object_storage (ro)</td>
            </tr>
            <tr className="border-b border-[var(--orbit-border)]/60">
              <td className="p-2.5 font-mono">orbit-workspace-agent</td>
              <td className="p-2.5">4101</td>
              <td className="p-2.5">Private only</td>
              <td className="p-2.5 font-mono">orbit_studio_workspaces</td>
            </tr>
            <tr className="border-b border-[var(--orbit-border)]/60">
              <td className="p-2.5 font-mono">orbit-build-worker</td>
              <td className="p-2.5">4103</td>
              <td className="p-2.5">Private only</td>
              <td className="p-2.5 font-mono">orbit_object_storage, caches</td>
            </tr>
            <tr>
              <td className="p-2.5 font-mono">supabase-db (PostgreSQL 15)</td>
              <td className="p-2.5">54322</td>
              <td className="p-2.5">Private only</td>
              <td className="p-2.5 font-mono">orbit_postgres_data</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {[
          ["/doc/self-host/windows", "Windows Setup", "Docker Desktop, WSL2, paths with spaces"],
          ["/doc/self-host/linux", "Linux & VPS", "Single-server deployment, TLS & DNS"],
          [
            "/doc/self-host/storage",
            "Storage & Caching",
            "Data classes, budgets & dry-run eviction",
          ],
          [
            "/doc/self-host/backup",
            "Backup & Restore",
            "AES-256-GCM archives & empty-target drills",
          ],
          [
            "/doc/self-host/upgrades",
            "Upgrades & Rollback",
            "Locked migrations & failure preservation",
          ],
          ["/doc/self-host/troubleshooting", "Troubleshooting", "Ports, secrets & missing Docker"],
        ].map(([href, title, desc]) => (
          <Link key={href} href={href ?? "/doc/self-host"} className="block">
            <Card className="h-full transition-colors hover:border-[var(--orbit-fg-muted)]">
              <CardHeader className="p-4">
                <CardTitle className="text-sm">{title}</CardTitle>
                <CardDescription className="text-xs">{desc}</CardDescription>
              </CardHeader>
            </Card>
          </Link>
        ))}
      </div>
    </article>
  );
}
