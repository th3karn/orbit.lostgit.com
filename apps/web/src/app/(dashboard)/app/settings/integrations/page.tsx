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
  title: "Connected Integrations",
};

export default function SettingsIntegrationsPage() {
  const env = getPublicGitHubStatus();
  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Connected Services</h1>
          <p className="text-sm text-[var(--orbit-fg-muted)]">
            Manage Orbit GitHub App authorization separately from Orbit sign-in providers.
          </p>
        </div>
        <Badge variant={env.state === "CONFIGURED" ? "success" : "warning"}>{env.state}</Badge>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Orbit GitHub App</CardTitle>
          <CardDescription>{describeGitHubConfigState(env.state)}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-sm text-[var(--orbit-fg-muted)]">
          <p>
            Disconnecting Orbit from GitHub revokes Orbit&apos;s connection and invalidates cached
            tokens. It does <strong>not</strong> uninstall the GitHub App from GitHub.com—you can
            revoke GitHub-side access anytime from your GitHub App settings.
          </p>
          <p>Independent local projects scanned with Orbit CLI are never deleted on disconnect.</p>
          <div className="flex flex-wrap gap-2 pt-2">
            <Button asChild variant="outline" size="sm">
              <Link href="/app/github">Open GitHub Dashboard</Link>
            </Button>
            <Button asChild variant="secondary" size="sm">
              <Link href="/doc/github/permissions">Review Permissions</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
