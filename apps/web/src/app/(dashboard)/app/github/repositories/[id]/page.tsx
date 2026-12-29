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

export default async function GitHubRepositoryDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const env = getPublicGitHubStatus();
  const tabs = [
    { label: "Overview", href: `/app/github/repositories/${encodeURIComponent(id)}` },
    { label: "Files", href: `/app/github/repositories/${encodeURIComponent(id)}/files` },
    { label: "Branches", href: `/app/github/repositories/${encodeURIComponent(id)}/branches` },
    { label: "Commits", href: `/app/github/repositories/${encodeURIComponent(id)}/commits` },
    {
      label: "Dependencies",
      href: `/app/github/repositories/${encodeURIComponent(id)}/dependencies`,
    },
  ];

  return (
    <div className="max-w-5xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Repository Details</h1>
          <p className="font-mono text-xs text-[var(--orbit-fg-muted)]">{id}</p>
        </div>
        <Badge variant={env.state === "CONFIGURED" ? "success" : "warning"}>{env.state}</Badge>
      </div>

      <nav
        aria-label="Repository detail tabs"
        className="flex flex-wrap gap-2 border-b border-[var(--orbit-border)] pb-3"
      >
        {tabs.map((tab) => (
          <Button key={tab.href} asChild variant="outline" size="sm">
            <Link href={tab.href}>{tab.label}</Link>
          </Button>
        ))}
      </nav>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Authorization Required</CardTitle>
          <CardDescription>{describeGitHubConfigState(env.state)}</CardDescription>
        </CardHeader>
        <CardContent className="text-sm text-[var(--orbit-fg-muted)]">
          Read-only metadata, branch resolution, commit history, static framework analysis, and
          dependency intelligence load only for authorized repositories after verified installation
          binding.
        </CardContent>
      </Card>
    </div>
  );
}
