import { bindings, defineConfig, defineWorker } from "cf/config";

export default defineConfig({
  worker: defineWorker({
    name: "orbit-lostgit-com",
    entrypoint: "vinext/server/fetch-handler",
    compatibilityDate: "2026-12-30",
    compatibilityFlags: ["nodejs_compat"],
    observability: {
      enabled: true,
      headSamplingRate: 1,
      redactQueryString: true,
      logs: { enabled: true },
      traces: { enabled: true },
    },
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*"],
    },
    env: {
      ASSETS: bindings.assets(),
      // Single-owner strategy: Cloudflare Dashboard owns ALL runtime variables & secrets
      // (Workers & Pages -> orbit-lostgit-com -> Settings -> Variables and Secrets):
      //   Non-secret vars: NEXT_PUBLIC_SITE_URL=https://orbit.lostgit.com, NEXT_PUBLIC_APP_NAME,
      //     NEXT_PUBLIC_GITHUB_REPO_URL, NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
      //     GITHUB_APP_ID, GITHUB_APP_SLUG, GITHUB_APP_CLIENT_ID, GITHUB_API_VERSION=2022-11-28,
      //     ORBIT_LOCAL_ONLY=false, ORBIT_PUBLIC_REGISTRATION_ENABLED=false, ORBIT_UNTRUSTED_EXECUTION_ENABLED=false
      //   Secrets: SUPABASE_SECRET_KEY / SUPABASE_SERVICE_ROLE_KEY, GITHUB_APP_CLIENT_SECRET,
      //     GITHUB_APP_PRIVATE_KEY, GITHUB_APP_WEBHOOK_SECRET
      // Do NOT re-add bindings.text(...) here or `cf deploy` will abort on Dashboard var conflicts.
      // Local CLI/Desktop and local dev stay offline-capable via local env / .env.local.
    },
  }),
});
