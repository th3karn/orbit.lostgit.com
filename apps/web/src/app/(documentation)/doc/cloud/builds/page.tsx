import { BUILD_FRAMEWORK_ADAPTERS } from "@orbit/build-contracts";
import { Badge, Card, CardDescription, CardHeader, CardTitle, CodeBlock } from "@orbit/ui";

export const metadata = {
  title: "Remote Builds",
};

export default function DocCloudBuildsPage() {
  return (
    <article className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">Remote Builds</h1>
        <Badge variant="warning">Local Verified / Live Worker Pending</Badge>
      </div>
      <p className="text-sm leading-6 text-[var(--orbit-fg-muted)]">
        Orbit separates logical build requests (<code>buildId</code>), execution attempts (
        <code>attemptId</code>), canonical input keys (<code>cacheKey</code>), and immutable outputs
        (<code>artifactId</code>). Builds run inside isolated workers—never inside the Next.js
        control plane.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        {Object.values(BUILD_FRAMEWORK_ADAPTERS).map((a) => (
          <Card key={a.framework}>
            <CardHeader className="p-4">
              <CardTitle className="text-sm capitalize">{a.framework}</CardTitle>
              <CardDescription className="text-xs">{a.notes}</CardDescription>
            </CardHeader>
          </Card>
        ))}
      </div>
      <CodeBlock
        title="Verify locally"
        language="powershell"
        code={`pnpm check:builds\npnpm test:build-cache\npnpm benchmark:builds`}
      />
    </article>
  );
}
