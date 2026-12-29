import { APPROVED_RUNTIME_TEMPLATES, resolveCloudDeploymentConfig } from "@orbit/cloud-contracts";
import { createRequestId, jsonOk } from "@/server/api-context";

export async function GET(request: Request) {
  const requestId = createRequestId(request);
  const cfg = resolveCloudDeploymentConfig(process.env);
  return jsonOk(
    {
      deploymentMode: cfg.mode,
      templates: APPROVED_RUNTIME_TEMPLATES,
      arbitraryImagesAllowed: false,
    },
    requestId,
  );
}
