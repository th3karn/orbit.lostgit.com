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
  title: "Connect GitHub",
};

export default async function GitHubConnectPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const env = getPublicGitHubStatus();
  const params = await searchParams;

  return (
    <div className="max-w-3xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Connect GitHub</h1>
          <p className="text-sm text-[var(--orbit-fg-muted)]">
            Separate from Supabase GitHub OAuth sign-in. Grants read-only repository discovery via
            the dedicated Orbit GitHub App.
          </p>
        </div>
        <Badge variant={env.state === "CONFIGURED" ? "success" : "warning"}>{env.state}</Badge>
      </div>

      {params.status ? (
        <div
          role="status"
          className="rounded-md border border-[var(--orbit-border)] bg-[var(--orbit-elevated)] p-3 text-xs text-[var(--orbit-fg-muted)]"
        >
          Callback status: <span className="font-mono text-[var(--orbit-fg)]">{params.status}</span>
        </div>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">GitHub App Authorization</CardTitle>
          <CardDescription>{describeGitHubConfigState(env.state)}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-sm text-[var(--orbit-fg-muted)]">
          <p>• Short-lived, single-use authorization state nonces protect callback redirects.</p>
          <p>
            • Installation identifiers from setup URLs are never trusted without independent
            verification.
          </p>
          <p>• Local Orbit CLI and Desktop scanning continue to work completely offline.</p>
          <div className="flex flex-wrap gap-2 pt-2">
            <Button asChild variant="outline" size="sm">
              <Link href="/app/github">Back to GitHub</Link>
            </Button>
            <Button asChild variant="secondary" size="sm">
              <Link href="/doc/github/connect">Read Setup Guide</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
