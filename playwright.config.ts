import fs from "node:fs";
import path from "node:path";
import { defineConfig } from "@playwright/test";

function resolveBrowserExecutable(): string | undefined {
  if (process.env.PLAYWRIGHT_SKIP_LOCAL_BROWSER === "1") {
    return undefined;
  }
  if (process.platform === "win32") {
    const candidates = [
      "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
      "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    ];
    for (const candidate of candidates) {
      if (fs.existsSync(candidate)) {
        return candidate;
      }
    }
  }
  return undefined;
}

const executablePath = resolveBrowserExecutable();

export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 30_000,
  retries: 0,
  reporter: "list",
  use: {
    baseURL: "http://127.0.0.1:3108",
    headless: true,
    ...(executablePath ? { launchOptions: { executablePath } } : {}),
  },
  webServer: {
    command: "node ./node_modules/next/dist/bin/next start -p 3108",
    cwd: path.resolve(process.cwd(), "apps/web"),
    url: "http://127.0.0.1:3108/api/v1/health",
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
  },
});
