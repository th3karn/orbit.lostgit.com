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
      // Exact match to Cloudflare Dashboard non-secret runtime `vars` (prevents `cf deploy` conflicts without `--force`).
      // Secrets (SUPABASE_SECRET_KEY, SUPABASE_SERVICE_ROLE_KEY, GITHUB_APP_CLIENT_SECRET,
      // GITHUB_APP_PRIVATE_KEY, GITHUB_APP_WEBHOOK_SECRET) stay EXCLUSIVELY in Dashboard Secrets.
      GITHUB_API_VERSION: bindings.text("2022-11-28"),
      GITHUB_APP_CLIENT_ID: bindings.text("Iv23liyfvpBRs1tbLBUh"),
      GITHUB_APP_ID: bindings.text("6453905"),
      GITHUB_APP_SLUG: bindings.text("orbit-by-lostgit"),
      NEXT_PUBLIC_APP_NAME: bindings.text("Orbit"),
      NEXT_PUBLIC_GITHUB_REPO_URL: bindings.text("https://github.com/th3karn/orbit.lostgit.com"),
      NEXT_PUBLIC_SITE_URL: bindings.text("https://orbit.lostgit.com"),
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: bindings.text(
        "sb_publishable_wafyztSpHgoXI-JIWqUMGQ_ZBQZm-0p",
      ),
      NEXT_PUBLIC_SUPABASE_URL: bindings.text("https://hswgyiyeewjcedmzxxei.supabase.co"),
      ORBIT_LOCAL_ONLY: bindings.text("false"),
      ORBIT_PUBLIC_REGISTRATION_ENABLED: bindings.text("false"),
      ORBIT_UNTRUSTED_EXECUTION_ENABLED: bindings.text("false"),
    },
  }),
});
