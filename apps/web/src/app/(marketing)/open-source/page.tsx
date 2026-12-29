import type { Metadata } from "next";
import Link from "next/link";
import { Badge, Card, CardContent, CardHeader, CardTitle } from "@orbit/ui";
import { SITE_CONFIG } from "@/config/site";

export const metadata: Metadata = {
  title: "Open Source",
  description:
    "Contributing to Orbit by LostGit Solutions, architecture conventions, and licensing status.",
};

export default function OpenSourcePage() {
  return (
    <div className="mx-auto max-w-4xl space-y-8 px-4 py-14 sm:px-6">
      <div className="space-y-3">
        <Badge variant="neutral">Open-Source Status</Badge>
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
          Open-Source Development
        </h1>
        <p className="text-sm text-[var(--orbit-fg-muted)] sm:text-base">
          Orbit is designed as an open-source developer infrastructure monorepo. Public repository
          metrics (stars, forks, contributors) are intentionally omitted until a public repository
          URL is verified and configured.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Licensing Status</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm text-[var(--orbit-fg-muted)]">
          <p>{SITE_CONFIG.licenseStatus}.</p>
          <p>
            No derived packages should be published publicly until the final license is approved by
            LostGit Solutions.
          </p>
          <Link
            href="/doc/contributing"
            className="inline-block text-xs font-medium text-[var(--orbit-accent)] hover:underline"
          >
            Read contributor guide →
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}
