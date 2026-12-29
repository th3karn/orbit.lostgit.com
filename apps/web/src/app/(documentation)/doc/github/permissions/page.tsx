import { PHASE9_GITHUB_APP_PERMISSIONS, PHASE9_WEBHOOK_EVENTS } from "@orbit/github";
import { Badge, Card, CardContent, CardHeader, CardTitle } from "@orbit/ui";

export const metadata = {
  title: "GitHub Permissions",
};

export default function DocGitHubPermissionsPage() {
  return (
    <article className="space-y-6">
      <h1 className="text-3xl font-semibold tracking-tight">GitHub Permissions &amp; Webhooks</h1>
      <p className="text-sm leading-6 text-[var(--orbit-fg-muted)]">
        Phase 09 enforces strict read-only least privilege. No repository write, PR, issue, actions,
        secrets, or admin permissions are requested.
      </p>
      <div className="space-y-3">
        {PHASE9_GITHUB_APP_PERMISSIONS.map((p) => (
          <Card key={p.permission}>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle className="font-mono text-base">{p.permission}</CardTitle>
                <Badge variant="neutral">{p.access}</Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-1 text-xs text-[var(--orbit-fg-muted)]">
              <p>{p.requiredFor}</p>
              <p>{p.unavailableBehavior}</p>
            </CardContent>
          </Card>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        {PHASE9_WEBHOOK_EVENTS.map((ev) => (
          <Badge key={ev} variant="neutral">
            {ev}
          </Badge>
        ))}
      </div>
    </article>
  );
}
