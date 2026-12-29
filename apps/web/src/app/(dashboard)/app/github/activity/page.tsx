import Link from "next/link";
import { describeGitHubConfigState } from "@orbit/github";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@orbit/ui";
import { getPublicGitHubStatus } from "@/server/github/config";

export const metadata = {
  title: "GitHub Sync Activity",
};

export default function GitHubActivityPage() {
  const env = getPublicGitHubStatus();
  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Synchronization Activity</h1>
          <p className="text-sm text-[var(--orbit-fg-muted)]">
            Durable webhook delivery records, background sync jobs, and integration audit events.
          </p>
        </div>
        <Badge variant={env.state === "CONFIGURED" ? "success" : "warning"}>{env.state}</Badge>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">No Integration Events Recorded</CardTitle>
          <CardDescription>{describeGitHubConfigState(env.state)}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-xs text-[var(--orbit-fg-muted)]">
          <p className="font-mono">GET /api/v1/github/activity · POST /api/v1/webhooks/github</p>
          <Button asChild variant="outline" size="sm">
            <Link href="/app/github">Back to GitHub</Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
