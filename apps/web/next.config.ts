import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: [
    "@orbit/ui",
    "@orbit/config",
    "@orbit/types",
    "@orbit/auth",
    "@orbit/database",
    "@orbit/github",
    "@orbit/repository-analysis",
    "@orbit/cloud-contracts",
    "@orbit/studio-contracts",
    "@orbit/build-contracts",
    "@orbit/billing",
  ],
};

export default nextConfig;
