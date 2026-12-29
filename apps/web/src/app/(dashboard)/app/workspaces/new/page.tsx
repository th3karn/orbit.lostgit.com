import Link from "next/link";
import {
  APPROVED_RUNTIME_TEMPLATES,
  DEFAULT_RESOURCE_PROFILES,
  resolveCloudDeploymentConfig,
} from "@orbit/cloud-contracts";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@orbit/ui";

export const metadata = {
  title: "Create Cloud Workspace",
};

export default function NewWorkspacePage() {
  const cfg = resolveCloudDeploymentConfig(process.env);

  return (
    <div className="max-w-5xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Create Cloud Workspace</h1>
          <p className="text-sm text-[var(--orbit-fg-muted)]">
            Guided provisioning wizard backed by explicit resource profiles, approved templates, and
            capability-based runtime admission.
          </p>
        </div>
        <Badge variant="warning">{cfg.mode}</Badge>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Provisioning Gate Status</CardTitle>
          <CardDescription>
            Real workspace execution requires an active trusted runtime worker (Docker for local
            dev, or verified gVisor/microVM sandboxing for multi-tenant cloud). No fake environments
            are created.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm">
            <Link href="/app/workspaces">Back to Workspaces</Link>
          </Button>
          <Button asChild variant="secondary" size="sm">
            <Link href="/doc/cloud/workspaces">Cloud Workspace Docs</Link>
          </Button>
        </CardContent>
      </Card>

      <div className="space-y-3">
        <h2 className="text-sm font-semibold">Approved Runtime Templates</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {APPROVED_RUNTIME_TEMPLATES.map((tpl) => (
            <Card key={tpl.id}>
              <CardHeader className="p-4">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="text-sm">{tpl.displayName}</CardTitle>
                  <Badge variant={tpl.supported ? "neutral" : "warning"}>
                    {tpl.supported ? `v${tpl.version}` : "Review"}
                  </Badge>
                </div>
                <CardDescription className="text-xs">{tpl.description}</CardDescription>
              </CardHeader>
            </Card>
          ))}
        </div>
      </div>

      <div className="space-y-3">
        <h2 className="text-sm font-semibold">Development Resource Profiles (Not Pricing Plans)</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {DEFAULT_RESOURCE_PROFILES.map((p) => (
            <Card key={p.id}>
              <CardHeader className="p-4">
                <CardTitle className="text-sm">{p.id}</CardTitle>
                <CardDescription className="font-mono text-xs">
                  {p.vcpu} vCPU · {p.memoryMiB} MiB · {p.persistentStorageGiB} GiB
                </CardDescription>
              </CardHeader>
              <CardContent className="px-4 pb-4 text-xs text-[var(--orbit-fg-muted)]">
                Idle sleep: {p.idleTimeoutMinutes}m · PIDs: {p.pidsLimit}
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    </div>
  );
}
