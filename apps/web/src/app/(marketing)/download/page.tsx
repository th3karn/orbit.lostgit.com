import type { Metadata } from "next";
import Link from "next/link";
import { ORBIT_BRAND } from "@orbit/config";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  CodeBlock,
} from "@orbit/ui";
import { PLATFORM_TARGETS } from "@/config/releases";

export const metadata: Metadata = {
  title: "Download Orbit",
  description:
    "Honest platform availability and verified source-build instructions for Orbit Desktop and CLI.",
};

export default function DownloadPage() {
  return (
    <div className="mx-auto max-w-6xl space-y-10 px-4 py-14 sm:px-6">
      <div className="max-w-2xl space-y-3">
        <Badge variant="warning">Source-Only · Signed Installers Not Yet Published</Badge>
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Download Orbit</h1>
        <p className="text-sm text-[var(--orbit-fg-muted)] sm:text-base">
          Current version <strong>v{ORBIT_BRAND.version}</strong>. We intentionally omit download
          buttons until signed, verified artifacts are published to an authorized release source.
          Inspect machine-readable release status at{" "}
          <Link href="/api/v1/releases" className="text-[var(--orbit-accent)] hover:underline">
            /api/v1/releases
          </Link>
          .
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {PLATFORM_TARGETS.map((target) => (
          <Card key={`${target.platform}-${target.arch}`}>
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="text-base">{target.label}</CardTitle>
                <Badge variant="neutral">Pending</Badge>
              </div>
              <CardDescription>{target.minRequirements}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 text-xs text-[var(--orbit-fg-muted)]">
              <p>Planned formats: {target.formats.join(", ")}</p>
              <p>{target.status}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Run Verified Source Build Today</CardTitle>
          <CardDescription>Requires Node.js &gt;= 20.18 and pnpm &gt;= 10</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <CodeBlock
            language="powershell"
            code={`pnpm install --frozen-lockfile\npnpm build:cli\npnpm orbit --version\npnpm dev:desktop:frontend`}
          />
          <Button asChild variant="outline">
            <Link href="/doc/installation">Full Installation Instructions</Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
