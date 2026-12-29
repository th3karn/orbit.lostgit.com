import type { Metadata } from "next";
import Link from "next/link";
import { Badge, Card, CardContent, CardHeader, CardTitle } from "@orbit/ui";

export const metadata: Metadata = {
  title: "Community",
  description: "How to participate in Orbit development safely and transparently.",
};

export default function CommunityPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-14 sm:px-6">
      <Badge variant="neutral">Community</Badge>
      <h1 className="text-3xl font-semibold tracking-tight">Community &amp; Collaboration</h1>
      <Card>
        <CardHeader>
          <CardTitle>Verified Contribution Channels</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm text-[var(--orbit-fg-muted)]">
          <p>
            External Discord/Slack community spaces are not yet launched — we do not display fake
            invite links or fabricated member counts.
          </p>
          <p>
            Follow our{" "}
            <Link href="/doc/contributing" className="text-[var(--orbit-accent)] hover:underline">
              Contributing Guide
            </Link>{" "}
            and{" "}
            <Link href="/security" className="text-[var(--orbit-accent)] hover:underline">
              Security Guidelines
            </Link>{" "}
            for local testing and pull request expectations.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
