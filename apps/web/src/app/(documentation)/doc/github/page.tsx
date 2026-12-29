import Link from "next/link";
import {
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  CodeBlock,
} from "@orbit/ui";

export const metadata = {
  title: "GitHub Integration Docs",
};

export default function DocGitHubPage() {
  return (
    <article className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">GitHub App Integration</h1>
        <Badge variant="warning">Foundation</Badge>
      </div>
      <p className="text-sm leading-6 text-[var(--orbit-fg-muted)]">
        Orbit connects to GitHub through a dedicated read-only GitHub App—strictly separated from
        Supabase GitHub OAuth sign-in. No real repositories are modified, cloned onto web servers,
        or executed during Phase 09.
      </p>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Documentation Topics</CardTitle>
          <CardDescription>Explore the GitHub App setup and security model.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-2 text-sm sm:grid-cols-2">
          <Link href="/doc/github/connect" className="text-[var(--orbit-accent)] hover:underline">
            Connect &amp; Installation Flow
          </Link>
          <Link
            href="/doc/github/permissions"
            className="text-[var(--orbit-accent)] hover:underline"
          >
            Least-Privilege Permissions &amp; Webhooks
          </Link>
          <Link href="/doc/github/import" className="text-[var(--orbit-accent)] hover:underline">
            Metadata-Only Repository Import
          </Link>
          <Link href="/doc/cli/github" className="text-[var(--orbit-accent)] hover:underline">
            CLI GitHub Commands
          </Link>
        </CardContent>
      </Card>
      <CodeBlock
        title="Required server-only environment variables"
        language="bash"
        code={`GITHUB_APP_ID=\nGITHUB_APP_SLUG=\nGITHUB_APP_CLIENT_ID=\nGITHUB_APP_CLIENT_SECRET=\nGITHUB_APP_PRIVATE_KEY=\nGITHUB_APP_WEBHOOK_SECRET=\nGITHUB_API_VERSION=2022-11-28`}
      />
    </article>
  );
}
