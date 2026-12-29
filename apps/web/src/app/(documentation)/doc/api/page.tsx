import type { Metadata } from "next";
import {
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  CodeBlock,
} from "@orbit/ui";

export const metadata: Metadata = {
  title: "API Reference",
  description: "Public versioned HTTP endpoints under https://orbit.lostgit.com/api/v1.",
};

export default function ApiDocPage() {
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Badge variant="success">Available</Badge>
        <h1 className="text-3xl font-semibold tracking-tight">HTTP API Reference (/api/v1)</h1>
        <p className="text-sm text-[var(--orbit-fg-muted)]">
          Public read-only endpoints served beneath <code>https://orbit.lostgit.com/api/v1</code>.
          No destructive filesystem mutations or user repository executions are exposed over HTTP.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Available Endpoints</CardTitle>
          <CardDescription>Returns structured JSON metadata</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-xs">
          <p>
            <code>GET /api/v1/health</code> — Service health &amp; honest cloud capability flags
          </p>
          <p>
            <code>GET /api/v1/version</code> — Product name, API version, and build phase
          </p>
          <p>
            <code>GET /api/v1/releases</code> — Validated public release registry (currently empty /
            source-only)
          </p>
          <CodeBlock language="bash" code={`curl https://orbit.lostgit.com/api/v1/releases`} />
        </CardContent>
      </Card>
    </div>
  );
}
