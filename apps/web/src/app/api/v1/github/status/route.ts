import { PHASE9_GITHUB_APP_PERMISSIONS, PHASE9_WEBHOOK_EVENTS } from "@orbit/github";
import { createRequestId } from "@/server/api-context";
import { getPublicGitHubStatus, githubJsonOk } from "@/server/github/config";
import { getTokenVaultConfig } from "@/server/github/credentials";

export async function GET(request: Request) {
  const requestId = createRequestId(request);
  const status = getPublicGitHubStatus();
  const vault = await getTokenVaultConfig();

  return githubJsonOk(
    {
      provider: "github-app",
      readOnly: true,
      configuration: status,
      tokenVault: {
        state: vault.state,
        configured: vault.state === "CONFIGURED",
      },
      permissions: PHASE9_GITHUB_APP_PERMISSIONS.map((p) => ({
        permission: p.permission,
        access: p.access,
        optional: p.optional,
      })),
      webhookEvents: PHASE9_WEBHOOK_EVENTS,
      cloudExecutionEnabled: false,
    },
    requestId,
  );
}
