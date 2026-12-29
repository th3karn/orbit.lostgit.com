import { recordAuditEvent } from "@/server/api-context";
import { githubJsonOk, requireGitHubConfiguredAndAuth } from "@/server/github/config";

export async function POST(request: Request) {
  const gate = await requireGitHubConfiguredAndAuth(request);
  if (!gate.ok) return gate.response;
  const { ctx } = gate;

  await recordAuditEvent({
    actorUserId: ctx.user.id,
    eventType: "GITHUB_DISCONNECTED",
    targetType: "github_connection",
    requestId: ctx.requestId,
    metadata: { note: "Does not automatically uninstall the GitHub App on GitHub.com." },
  });

  return githubJsonOk(
    {
      disconnected: true,
      uninstalledOnGitHub: false,
      note: "Disconnecting Orbit revokes Orbit's local association and invalidates cached tokens. Uninstall the App separately on GitHub to revoke GitHub-side installation access.",
    },
    ctx.requestId,
  );
}
