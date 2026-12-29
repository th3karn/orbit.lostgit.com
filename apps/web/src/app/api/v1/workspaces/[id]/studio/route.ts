import {
  STUDIO_LANGUAGE_CAPABILITIES,
  validatePreviewOriginIsolation,
} from "@orbit/studio-contracts";
import { jsonOk, requireAuthenticatedContext } from "@/server/api-context";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAuthenticatedContext(request);
  if (!auth.ok) return auth.response;
  const { id } = await context.params;
  const previewCheck = validatePreviewOriginIsolation({
    controlPlaneOrigin: process.env.NEXT_PUBLIC_SITE_URL?.trim() || "https://orbit.lostgit.com",
    previewOrigin: process.env.ORBIT_PREVIEW_BASE_DOMAIN
      ? `https://preview.${process.env.ORBIT_PREVIEW_BASE_DOMAIN.replace(/^https?:\/\//, "")}`
      : null,
  });

  return jsonOk(
    {
      workspaceId: id,
      connectionState: "WORKSPACE_STOPPED",
      capabilities: {
        files: "requires-workspace-agent",
        terminal: "TERMINAL_UNAVAILABLE",
        preview: previewCheck.safe ? "requires-running-server" : "PREVIEW_UNAVAILABLE",
        languageServices: STUDIO_LANGUAGE_CAPABILITIES,
      },
      previewOriginIsolation: previewCheck,
    },
    auth.ctx.requestId,
  );
}
