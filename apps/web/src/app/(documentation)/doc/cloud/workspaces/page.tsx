import { Badge, CodeBlock } from "@orbit/ui";

export const metadata = {
  title: "Cloud Workspaces Architecture",
};

export default function DocCloudWorkspacesPage() {
  return (
    <article className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">Cloud Workspaces</h1>
        <Badge variant="warning">Foundation</Badge>
      </div>
      <p className="text-sm leading-6 text-[var(--orbit-fg-muted)]">
        Orbit separates the Next.js control plane from dedicated runtime workers. Managed
        multi-tenant execution remains disabled until verified gVisor/microVM sandboxing, enforced
        storage quotas, and isolated preview origins are deployed.
      </p>
      <CodeBlock
        title="Deployment Modes"
        language="text"
        code={`LOCAL_DEVELOPMENT     - Localhost-only Docker development & benign fixtures\nSELF_HOSTED_TRUSTED   - Explicit opt-in for trusted single-user projects\nMANAGED_MULTI_TENANT  - Requires gVisor/microVM + CPU/RAM/PID/storage/network enforcement`}
      />
    </article>
  );
}
