import { APPROVED_RUNTIME_TEMPLATES, DEFAULT_RESOURCE_PROFILES } from "@orbit/cloud-contracts";
import { Badge, Card, CardDescription, CardHeader, CardTitle } from "@orbit/ui";

export const metadata = {
  title: "Runtime Templates & Resource Profiles",
};

export default function DocCloudTemplatesPage() {
  return (
    <article className="space-y-6">
      <h1 className="text-3xl font-semibold tracking-tight">Runtime Templates &amp; Profiles</h1>
      <p className="text-sm text-[var(--orbit-fg-muted)]">
        Arbitrary user container images are rejected in Phase 10. All profiles use explicit MiB/GiB
        units and are configurable development defaults—not commercial pricing plans.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        {APPROVED_RUNTIME_TEMPLATES.map((t) => (
          <Card key={t.id}>
            <CardHeader className="p-4">
              <div className="flex items-center justify-between">
                <CardTitle className="text-sm">{t.displayName}</CardTitle>
                <Badge variant={t.supported ? "neutral" : "warning"}>
                  {t.supported ? `v${t.version}` : "Review"}
                </Badge>
              </div>
              <CardDescription className="text-xs">{t.description}</CardDescription>
            </CardHeader>
          </Card>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {DEFAULT_RESOURCE_PROFILES.map((p) => (
          <Card key={p.id}>
            <CardHeader className="p-4">
              <CardTitle className="text-sm">{p.id}</CardTitle>
              <CardDescription className="font-mono text-xs">
                {p.vcpu} vCPU · {p.memoryMiB} MiB · {p.persistentStorageGiB} GiB · idle=
                {p.idleTimeoutMinutes}m
              </CardDescription>
            </CardHeader>
          </Card>
        ))}
      </div>
    </article>
  );
}
