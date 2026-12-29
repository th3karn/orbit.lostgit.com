import type { Metadata } from "next";
import { Badge, Card, CardContent, CardHeader, CardTitle } from "@orbit/ui";

export const metadata: Metadata = {
  title: "Terms of Use (Draft)",
  description: "Draft terms status pending owner legal review.",
};

export default function TermsPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-14 sm:px-6">
      <Badge variant="warning">Draft — Pending Legal Review</Badge>
      <h1 className="text-3xl font-semibold tracking-tight">Terms of Use</h1>
      <Card>
        <CardHeader>
          <CardTitle>Placeholder Pending Approval</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-[var(--orbit-fg-muted)]">
          Approved legal terms, corporate registration details, and governing jurisdiction have not
          yet been finalized by LostGit Solutions. This draft page intentionally omits invented
          legal language.
        </CardContent>
      </Card>
    </div>
  );
}
