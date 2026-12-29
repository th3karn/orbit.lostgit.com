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
  EmptyState,
} from "@orbit/ui";
import { GitBranch } from "lucide-react";
import { getPublicGitHubStatus } from "@/server/github/config";

export const metadata = {
  title: "GitHub Repositories",
};

export default function GitHubRepositoriesPage() {
  const env = getPublicGitHubStatus();

  return (
    <div className="max-w-5xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Repository Explorer</h1>
          <p className="text-sm text-[var(--orbit-fg-muted)]">
            Search, filter, and inspect authorized public, private, and organization repositories.
          </p>
        </div>
        <Badge variant={env.state === "CONFIGURED" ? "success" : "warning"}>{env.state}</Badge>
      </div>

      <EmptyState
        icon={<GitBranch className="h-5 w-5" />}
        title="No authorized repositories connected"
        description={describeGitHubConfigState(env.state)}
        action={
          <Button asChild variant="primary" size="sm">
            <Link href="/app/github/connect">Connect GitHub App</Link>
          </Button>
        }
      />

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Supported Filters & Endpoints</CardTitle>
          <CardDescription className="font-mono text-xs">
            GET
            /api/v1/github/repositories?search=&amp;visibility=&amp;language=&amp;archived=&amp;imported=&amp;sort=updated&amp;page=1
          </CardDescription>
        </CardHeader>
        <CardContent className="text-xs text-[var(--orbit-fg-muted)]">
          GitHub repository size metadata is never misrepresented as installed local node_modules
          disk consumption.
        </CardContent>
      </Card>
    </div>
  );
}
