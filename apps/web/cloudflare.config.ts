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
      // Safe plain-text defaults retained across redeployments.
      // Override secrets (SUPABASE_SECRET_KEY, GITHUB_APP_*) strictly in Cloudflare Dashboard.
      ORBIT_LOCAL_ONLY: bindings.text("true"),
      ORBIT_PUBLIC_REGISTRATION_ENABLED: bindings.text("false"),
      ORBIT_UNTRUSTED_EXECUTION_ENABLED: bindings.text("false"),
      GITHUB_API_VERSION: bindings.text("2022-11-28"),
    },
  }),
});
