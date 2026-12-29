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
  title: "GitHub Installations",
};

export default async function GitHubInstallationsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const env = getPublicGitHubStatus();
  const params = await searchParams;

  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">GitHub App Installations</h1>
          <p className="text-sm text-[var(--orbit-fg-muted)]">
            Manage personal and organization installations with explicit Orbit tenant bindings.
          </p>
        </div>
        <Badge variant={env.state === "CONFIGURED" ? "success" : "warning"}>{env.state}</Badge>
      </div>

      {params.status ? (
        <div
          role="status"
          className="rounded-md border border-[var(--orbit-border)] bg-[var(--orbit-elevated)] p-3 text-xs text-[var(--orbit-fg-muted)]"
        >
          Setup status: <span className="font-mono text-[var(--orbit-fg)]">{params.status}</span>
        </div>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">No Authorized Installations</CardTitle>
          <CardDescription>{describeGitHubConfigState(env.state)}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-sm text-[var(--orbit-fg-muted)]">
          <p>
            Installations support selected repositories, organization approval pending states,
            suspension notices, and independent ownership verification.
          </p>
          <Button asChild variant="outline" size="sm">
            <Link href="/app/github/connect">Connect GitHub</Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
