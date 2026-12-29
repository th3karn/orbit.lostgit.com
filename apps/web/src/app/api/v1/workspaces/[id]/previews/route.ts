import { validatePreviewOriginIsolation } from "@orbit/studio-contracts";
import { jsonError, requireAuthenticatedContext } from "@/server/api-context";

export async function POST(request: Request) {
  const auth = await requireAuthenticatedContext(request);
  if (!auth.ok) return auth.response;
  const check = validatePreviewOriginIsolation({
    controlPlaneOrigin: process.env.NEXT_PUBLIC_SITE_URL?.trim() || "https://orbit.lostgit.com",
    previewOrigin: process.env.ORBIT_PREVIEW_BASE_DOMAIN
      ? `https://preview.${process.env.ORBIT_PREVIEW_BASE_DOMAIN.replace(/^https?:\/\//, "")}`
      : null,
  });
  return jsonError(
    "SERVICE_UNAVAILABLE",
    check.safe
      ? "PREVIEW_UNAVAILABLE: No active development server is running in this workspace."
      : `PREVIEW_UNAVAILABLE: ${check.reason}`,
    auth.ctx.requestId,
  );
}
