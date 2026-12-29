import { validatePreviewOriginIsolation } from "@orbit/studio-contracts";
import { OrbitStudioShell } from "@/features/studio/OrbitStudioShell";

export const metadata = {
  title: "Orbit Studio",
};

export default async function WorkspaceStudioPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const check = validatePreviewOriginIsolation({
    controlPlaneOrigin: process.env.NEXT_PUBLIC_SITE_URL?.trim() || "https://orbit.lostgit.com",
    previewOrigin: process.env.ORBIT_PREVIEW_BASE_DOMAIN
      ? `https://preview.${process.env.ORBIT_PREVIEW_BASE_DOMAIN.replace(/^https?:\/\//, "")}`
      : null,
  });

  return (
    <OrbitStudioShell workspaceId={id} previewIsolated={check.safe} previewNotice={check.reason} />
  );
}
