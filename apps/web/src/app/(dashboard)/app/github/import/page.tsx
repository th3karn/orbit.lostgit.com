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
  title: "Import GitHub Repository",
};

const STEPS = [
  "Choose personal account or authorized organization",
  "Choose GitHub App installation",
  "Select authorized repository",
  "Select branch & resolve immutable commit SHA",
  "Run static framework, monorepo, and runtime analysis",
  "Choose project root or workspace members",
  "Choose destination Orbit workspace & review privacy",
  "Confirm idempotent metadata-only import (no cloud compute started)",
] as const;

export default function GitHubImportPage() {
  const env = getPublicGitHubStatus();
  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Repository Import Wizard</h1>
          <p className="text-sm text-[var(--orbit-fg-muted)]">
            Metadata-only import preparing authorized repositories for future Phase 10 cloud
            workspaces.
          </p>
        </div>
        <Badge variant={env.state === "CONFIGURED" ? "success" : "warning"}>{env.state}</Badge>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Import Workflow</CardTitle>
          <CardDescription>{describeGitHubConfigState(env.state)}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 text-sm text-[var(--orbit-fg-muted)]">
          <ol className="list-decimal space-y-1.5 pl-5">
            {STEPS.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
          <div className="flex flex-wrap gap-2 pt-3">
            <Button asChild variant="outline" size="sm">
              <Link href="/app/github/connect">Connect GitHub</Link>
            </Button>
            <Button asChild variant="secondary" size="sm">
              <Link href="/doc/github/import">Import Documentation</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
