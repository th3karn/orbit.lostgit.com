import { defineConfig } from "vitest/config";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "apps/web/src"),
      "@orbit/types": path.resolve(__dirname, "packages/types/src/index.ts"),
      "@orbit/config/node": path.resolve(__dirname, "packages/config/src/node.ts"),
      "@orbit/config": path.resolve(__dirname, "packages/config/src/index.ts"),
      "@orbit/logger": path.resolve(__dirname, "packages/logger/src/index.ts"),
      "@orbit/storage": path.resolve(__dirname, "packages/storage/src/index.ts"),
      "@orbit/dependencies": path.resolve(__dirname, "packages/dependencies/src/index.ts"),
      "@orbit/cache": path.resolve(__dirname, "packages/cache/src/index.ts"),
      "@orbit/scanner": path.resolve(__dirname, "packages/scanner/src/index.ts"),
      "@orbit/duplicates": path.resolve(__dirname, "packages/duplicates/src/index.ts"),
      "@orbit/indexer": path.resolve(__dirname, "packages/indexer/src/index.ts"),
      "@orbit/insights": path.resolve(__dirname, "packages/insights/src/index.ts"),
      "@orbit/reports": path.resolve(__dirname, "packages/reports/src/index.ts"),
      "@orbit/policies": path.resolve(__dirname, "packages/policies/src/index.ts"),
      "@orbit/recovery": path.resolve(__dirname, "packages/recovery/src/index.ts"),
      "@orbit/cleanup": path.resolve(__dirname, "packages/cleanup/src/index.ts"),
      "@orbit/lifecycle": path.resolve(__dirname, "packages/lifecycle/src/index.ts"),
      "@orbit/shared-store": path.resolve(__dirname, "packages/shared-store/src/index.ts"),
      "@orbit/installer": path.resolve(__dirname, "packages/installer/src/index.ts"),
      "@orbit/migration": path.resolve(__dirname, "packages/migration/src/index.ts"),
      "@orbit/native-engine": path.resolve(__dirname, "packages/native-engine/src/index.ts"),
      "@orbit/auth": path.resolve(__dirname, "packages/auth/src/index.ts"),
      "@orbit/database": path.resolve(__dirname, "packages/database/src/index.ts"),
      "@orbit/github/server": path.resolve(__dirname, "packages/github/src/server.ts"),
      "@orbit/github": path.resolve(__dirname, "packages/github/src/index.ts"),
      "@orbit/repository-analysis": path.resolve(
        __dirname,
        "packages/repository-analysis/src/index.ts",
      ),
      "@orbit/cloud-contracts": path.resolve(__dirname, "packages/cloud-contracts/src/index.ts"),
      "@orbit/runtime-provider": path.resolve(__dirname, "packages/runtime-provider/src/index.ts"),
      "@orbit/studio-contracts": path.resolve(__dirname, "packages/studio-contracts/src/index.ts"),
      "@orbit/workspace-agent": path.resolve(__dirname, "services/workspace-agent/src/index.ts"),
      "@orbit/realtime-gateway": path.resolve(__dirname, "services/realtime-gateway/src/index.ts"),
      "@orbit/build-contracts": path.resolve(__dirname, "packages/build-contracts/src/index.ts"),
      "@orbit/artifact-storage": path.resolve(__dirname, "packages/artifact-storage/src/index.ts"),
      "@orbit/build-worker": path.resolve(__dirname, "services/build-worker/src/index.ts"),
      "@orbit/self-host": path.resolve(__dirname, "packages/self-host/src/index.ts"),
      "@orbit/billing": path.resolve(__dirname, "packages/billing/src/index.ts"),
      "@orbit/core": path.resolve(__dirname, "packages/core/src/index.ts"),
    },
  },
  test: {
    environment: "node",
    testTimeout: 15_000,
    include: ["**/tests/**/*.test.ts"],
    exclude: ["**/node_modules/**", "**/.git/**", "**/tests/e2e/**"],
    coverage: {
      provider: "v8",
      reporter: ["text", "json-summary"],
      include: ["packages/*/src/**/*.ts", "apps/cli/src/**/*.ts"],
    },
  },
});
