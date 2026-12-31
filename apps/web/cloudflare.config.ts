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
      // Repository-owned production defaults (do NOT duplicate or override these in Cloudflare Dashboard).
      // Build-time public vars (NEXT_PUBLIC_*) belong in Dashboard -> Settings -> Build -> Variables.
      // Runtime secrets (SUPABASE_SECRET_KEY, GITHUB_APP_*) belong ONLY in Dashboard -> Settings -> Variables and Secrets.
      // Local CLI/Desktop and local dev stay offline-capable via local env / .env.local (ORBIT_LOCAL_ONLY=true).
      ORBIT_LOCAL_ONLY: bindings.text("false"),
      ORBIT_PUBLIC_REGISTRATION_ENABLED: bindings.text("false"),
      ORBIT_UNTRUSTED_EXECUTION_ENABLED: bindings.text("false"),
      GITHUB_API_VERSION: bindings.text("2022-11-28"),
    },
  }),
});
