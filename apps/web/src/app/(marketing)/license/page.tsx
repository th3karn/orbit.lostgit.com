import type { Metadata } from "next";
import { Badge, Card, CardContent, CardHeader, CardTitle } from "@orbit/ui";
import { SITE_CONFIG } from "@/config/site";

export const metadata: Metadata = {
  title: "License",
  description: "Current open-source licensing status for Orbit by LostGit Solutions.",
};

export default function LicensePage() {
  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-14 sm:px-6">
      <Badge variant="warning">Pending Owner Approval</Badge>
      <h1 className="text-3xl font-semibold tracking-tight">License Status</h1>
      <Card>
        <CardHeader>
          <CardTitle>{SITE_CONFIG.licenseStatus}</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-[var(--orbit-fg-muted)]">
          Until a final license file is approved and committed at the repository root, Orbit should
          not be redistributed or published as a derived public package.
        </CardContent>
      </Card>
    </div>
  );
}
