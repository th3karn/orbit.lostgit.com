import { DEFAULT_RESOURCE_PROFILES, resolveCloudDeploymentConfig } from "@orbit/cloud-contracts";
import { createRequestId, jsonOk } from "@/server/api-context";

export async function GET(request: Request) {
  const requestId = createRequestId(request);
  const cfg = resolveCloudDeploymentConfig(process.env);
  return jsonOk(
    {
      deploymentMode: cfg.mode,
      profiles: DEFAULT_RESOURCE_PROFILES,
      note: "Configurable development defaults in explicit MiB/GiB units; not commercial pricing plans.",
    },
    requestId,
  );
}
