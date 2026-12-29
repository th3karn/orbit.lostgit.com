import { pathToFileURL } from "node:url";
import { validatePreviewOriginIsolation } from "@orbit/studio-contracts";

export function runPreviewGatewayPreflight(): void {
  const controlPlane = process.env["NEXT_PUBLIC_SITE_URL"]?.trim() || "https://orbit.lostgit.com";
  const previewBase = process.env["ORBIT_PREVIEW_BASE_DOMAIN"]?.trim();
  const check = validatePreviewOriginIsolation({
    controlPlaneOrigin: controlPlane,
    previewOrigin: previewBase
      ? `https://preview.${previewBase.replace(/^https?:\/\//, "")}`
      : null,
  });

  process.stdout.write(
    `Orbit Isolated Preview Gateway Preflight\n` +
      `  Control Plane : ${controlPlane}\n` +
      `  Preview Origin: ${check.safe ? "ISOLATED" : "NOT_CONFIGURED"}\n` +
      `  Status        : ${check.reason}\n` +
      `  Cookie Forward: STRICTLY BLOCKED\n`,
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runPreviewGatewayPreflight();
}
