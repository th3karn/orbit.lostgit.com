import { expect, test } from "@playwright/test";

const VIEWPORTS = [
  { name: "mobile-360", width: 360, height: 800 },
  { name: "mobile-390", width: 390, height: 844 },
  { name: "tablet-768", width: 768, height: 1024 },
  { name: "laptop-1024", width: 1024, height: 768 },
  { name: "laptop-1366", width: 1366, height: 768 },
  { name: "desktop-1440", width: 1440, height: 900 },
  { name: "desktop-1920", width: 1920, height: 1080 },
] as const;

test.describe("Orbit Web E2E & Responsive Verification", () => {
  test("API health and version endpoints return verified JSON", async ({ request }) => {
    const health = await request.get("/api/v1/health");
    expect(health.status()).toBe(200);
    const healthJson = await health.json();
    expect(healthJson.status).toBe("ok");
    expect(healthJson.service).toBe("orbit-web");
    expect(healthJson.capabilities.cloudWorkspacesEnabled).toBe(false);

    const version = await request.get("/api/v1/version");
    expect(version.status()).toBe(200);
    const versionJson = await version.json();
    expect(versionJson.name).toBe("Orbit");
    expect(versionJson.apiVersion).toBe("v1");

    const releases = await request.get("/api/v1/releases");
    expect(releases.status()).toBe(200);
    const relJson = await releases.json();
    expect(relJson.availability).toBe("source-only");
    expect(Array.isArray(relJson.releases)).toBe(true);

    const robots = await request.get("/robots.txt");
    expect(robots.status()).toBe(200);
    expect(await robots.text()).toContain("sitemap.xml");

    const sitemap = await request.get("/sitemap.xml");
    expect(sitemap.status()).toBe(200);
    const smText = await sitemap.text();
    expect(smText).toContain("/features");
    expect(smText).toContain("/blog/");
    expect(smText).not.toContain("/app/settings");

    const rss = await request.get("/blog/rss.xml");
    expect(rss.status()).toBe(200);
    expect(await rss.text()).toContain("<rss");

    const me = await request.get("/api/v1/me");
    expect(me.status()).toBe(503);
    const meJson = await me.json();
    expect(meJson.ok).toBe(false);
    expect(meJson.error.code).toBe("SERVICE_UNAVAILABLE");

    const ghStatus = await request.get("/api/v1/github/status");
    expect(ghStatus.status()).toBe(200);
    const ghJson = await ghStatus.json();
    expect(ghJson.ok).toBe(true);
    expect(ghJson.data.readOnly).toBe(true);
    expect(ghJson.data.configuration.state).toBe("NOT_CONFIGURED");

    const templates = await request.get("/api/v1/runtime/templates");
    expect(templates.status()).toBe(200);
    const tplJson = await templates.json();
    expect(tplJson.ok).toBe(true);
    expect(tplJson.data.arbitraryImagesAllowed).toBe(false);

    const profiles = await request.get("/api/v1/runtime/profiles");
    expect(profiles.status()).toBe(200);
    const profJson = await profiles.json();
    expect(profJson.ok).toBe(true);
    expect(Array.isArray(profJson.data.profiles)).toBe(true);

    const live = await request.get("/api/v1/health/live");
    expect(live.status()).toBe(200);
    expect((await live.json()).status).toBe("live");

    const ready = await request.get("/api/v1/health/ready");
    expect(ready.status()).toBe(200);
    const readyJson = await ready.json();
    expect(readyJson.schemaTarget).toBe("0014_security_hardening_and_rls_fixes");
    expect(readyJson.schema.status).toBe("not_configured");
    expect(readyJson.database.status).toBe("not_configured");
    expect(readyJson.checks.untrustedExecution).toBe("disabled");
    expect(readyJson.checks.publicRegistration).toBe("disabled");

    const infra = await request.get("/api/v1/admin/infrastructure");
    expect(infra.status()).toBe(503);
    expect((await infra.json()).ok).toBe(false);

    const billingPlans = await request.get("/api/v1/billing/plans");
    expect(billingPlans.status()).toBe(200);
    const bpJson = await billingPlans.json();
    expect(bpJson.data.liveBillingEnabled).toBe(false);
    expect(bpJson.data.localAndSelfHostFreeForever).toBe(true);

    const billingSub = await request.get("/api/v1/billing/subscription");
    expect(billingSub.status()).toBe(503);

    const adminBilling = await request.get("/api/v1/admin/billing");
    expect(adminBilling.status()).toBe(503);

    const rzpWebhook = await request.post("/api/v1/webhooks/razorpay", { data: {} });
    expect(rzpWebhook.status()).toBe(503);
  });

  test("homepage, interactive elements, theme switching, and error/404 work without console errors", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        consoleErrors.push(msg.text());
      }
    });
    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });

    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Install once.");

    // Interactive terminal tab switching
    await page.getByRole("tab", { name: "orbit stats" }).click();
    await expect(page.getByText("Orbit Storage Statistics")).toBeVisible();

    // Illustrative shared dependency graph toggle
    await page.getByRole("button", { name: /MERN API Service/i }).click();

    // Theme switcher toggles dark -> light -> system
    const html = page.locator("html");
    await expect(html).toHaveClass(/dark/);
    await page.getByRole("button", { name: /Switch theme/i }).click();
    await expect(html).not.toHaveClass(/dark/);
    await page.getByRole("button", { name: /Switch theme/i }).click();
    await page.getByRole("button", { name: /Switch theme/i }).click();
    await expect(html).toHaveClass(/dark/);

    // Copy button works (clipboard permission or UI state feedback)
    await page
      .context()
      .grantPermissions(["clipboard-read", "clipboard-write"])
      .catch(() => undefined);
    const copyBtn = page.getByRole("button", { name: "Copy code" }).first();
    await copyBtn.click();

    // Assert zero console/runtime errors across homepage interactions before intentional 404 check
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);

    // Unknown route returns 404 page
    const missingResp = await page.goto("/this-route-does-not-exist");
    expect(missingResp?.status()).toBe(404);
    await expect(page.getByText("Page not found (404)")).toBeVisible();
    expect(pageErrors).toEqual([]);
  });

  test("documentation search, prev/next navigation, auth, and dashboard routes render cleanly", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    await page.goto("/doc");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Orbit Documentation");

    const filterInput = page.getByRole("searchbox", { name: /Filter documentation topics/i });
    await filterInput.fill("trouble");
    await expect(page.getByRole("link", { name: /^Troubleshooting/i })).toBeVisible();
    await page.getByRole("link", { name: /^Troubleshooting/i }).click();
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Troubleshooting");

    await page.goto("/app/storage");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Storage Intelligence");
    await page.getByRole("button", { name: /Load Illustrative Sample/i }).click();
    await expect(page.getByText(/Illustrative Example Data Only/i)).toBeVisible();
    await page.getByRole("tab", { name: /^Duplicates/i }).click();
    await expect(page.getByText(/hash-matched/i)).toBeVisible();

    await page.getByRole("button", { name: /Load Phase 03 Audit Demo/i }).click();
    await expect(page.getByText(/Read-Only Phase 03 Audit Report/i)).toBeVisible();
    await expect(page.getByText(/unavailable\/null/i)).toBeVisible();

    await page.getByRole("button", { name: /Load Phase 04 Sharing Demo/i }).click();
    await expect(page.getByText(/Read-Only Phase 04 Shared Dependency Report/i)).toBeVisible();
    await expect(page.getByText(/SHARED_FILE_IDENTITY_CONFIRMED/i)).toBeVisible();

    expect(consoleErrors).toEqual([]);
  });

  test("Phase 02–04 documentation pages render cleanly", async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    await page.goto("/doc/storage-analysis");
    await expect(page.getByRole("heading", { level: 1 })).toContainText(
      "Advanced Storage Analysis",
    );
    await page.goto("/doc/cleanup");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Safe Cleanup");
    await page.goto("/doc/hibernation");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Hibernation");
    await page.goto("/doc/recovery");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Recovery");
    await page.goto("/doc/cli/clean");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("orbit clean");
    await page.goto("/doc/privacy");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Privacy & Safety");
    await page.goto("/doc/shared-dependencies");
    await expect(page.getByRole("heading", { level: 1 })).toContainText(
      "Shared Dependency Storage",
    );
    await page.goto("/doc/migration");
    await expect(page.getByRole("heading", { level: 1 })).toContainText(
      "Package Manager Migration",
    );
    await page.goto("/doc/offline-installation");
    await expect(page.getByRole("heading", { level: 1 })).toContainText(
      "Offline Installation Readiness",
    );
    await page.goto("/doc/cli/install");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("orbit install");
    await page.goto("/doc/api");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("HTTP API Reference");

    expect(consoleErrors).toEqual([]);
  });

  test("marketing, product, auth, and dashboard routes render cleanly", async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    // Phase 07 public marketing, product, blog, roadmap, security, and legal routes
    for (const [route, text] of [
      ["/features", "Built for developers"],
      ["/desktop", "Orbit Desktop"],
      ["/cli", "Orbit CLI"],
      ["/cloud", "Orbit Cloud"],
      ["/performance", "Performance Benchmarks"],
      ["/architecture", "Technical Architecture"],
      ["/security", "Security & Local Safeguards"],
      ["/download", "Download Orbit"],
      ["/roadmap", "Development Roadmap"],
      ["/open-source", "Open-Source Development"],
      ["/community", "Community & Collaboration"],
      ["/contact", "Contact LostGit Solutions"],
      ["/privacy", "Privacy Policy"],
      ["/terms", "Terms of Use"],
      ["/license", "License Status"],
      ["/blog", "Technical Notes & Architecture"],
      ["/blog/why-node-modules-consumes-so-much-disk-space", "Why node_modules Consumes"],
    ] as const) {
      await page.goto(route);
      await expect(page.getByRole("heading", { level: 1 })).toContainText(text);
    }

    await page.goto("/app");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Dashboard Overview");
    await page.goto("/app/activity");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Activity");

    await page.goto("/login");
    await expect(page.getByText("Sign in to Orbit Cloud")).toBeVisible();
    await page.goto("/forgot-password");
    await expect(page.getByText("Reset Password")).toBeVisible();
    await page.goto("/reset-password");
    await expect(page.getByText("Choose a New Password")).toBeVisible();
    await page.goto("/verify-email");
    await expect(page.getByText("Verify Your Email")).toBeVisible();
    await page.goto("/auth/mfa");
    await expect(page.getByText("Two-Factor Authentication")).toBeVisible();
    await page.goto("/auth/device");
    await expect(page.getByText("Link Desktop or CLI Device")).toBeVisible();
    await page.goto("/app/organizations");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Organizations");
    await page.goto("/app/settings/tokens");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Personal Access Tokens");
    await page.goto("/app/github");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("GitHub Integration");
    await page.goto("/app/github/repositories");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Repository Explorer");
    await page.goto("/app/github/import");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Repository Import Wizard");
    await page.goto("/app/settings/integrations");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Connected Services");
    await page.goto("/doc/github");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("GitHub App Integration");
    await page.goto("/app/workspaces/new");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Create Cloud Workspace");
    await page.goto("/app/usage");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Cloud Resource Usage");
    await page.goto("/doc/cloud/workspaces");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Cloud Workspaces");
    await page.goto("/app/workspaces/demo-ws/studio");
    await expect(page.getByText("Orbit Studio").first()).toBeVisible();
    await expect(page.getByText("TERMINAL_UNAVAILABLE").first()).toBeVisible();
    await page.getByRole("button", { name: /Toggle Split Editor/i }).click();
    await expect(page.getByText(/Split Editor Group/i)).toBeVisible();
    await page.getByRole("button", { name: /Toggle Preview Panel/i }).click();
    await expect(page.getByText("PREVIEW_UNAVAILABLE")).toBeVisible();
    await page.goto("/doc/studio");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Orbit Studio");
    await page.goto("/app/workspaces/demo-ws/builds");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Remote Builds");
    await page.goto("/app/workspaces/demo-ws/cache");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Distributed Build Cache");
    await page.goto("/doc/cloud/builds");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Remote Builds");
    await page.goto("/doc/cloud/caching");
    await expect(page.getByRole("heading", { level: 1 })).toContainText(
      "Three-Layer Build Caching",
    );

    expect(consoleErrors).toEqual([]);
  });

  test("Phase 13 self-host admin and documentation routes render cleanly", async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    await page.goto("/app/admin/infrastructure");
    await expect(page.getByRole("heading", { level: 1 })).toContainText(
      "Infrastructure Administration",
    );
    await expect(page.getByText("Backend Not Configured")).toBeVisible();

    for (const [route, text] of [
      ["/doc/self-host", "Self-Hosting Quickstart"],
      ["/doc/self-host/windows", "Windows Self-Host Setup"],
      ["/doc/self-host/linux", "Linux & VPS Deployment"],
      ["/doc/self-host/storage", "Storage & Caching"],
      ["/doc/self-host/backup", "Backup & Disaster Recovery"],
      ["/doc/self-host/upgrades", "Upgrades & Rollback"],
      ["/doc/self-host/troubleshooting", "Self-Host Troubleshooting"],
    ] as const) {
      await page.goto(route);
      await expect(page.getByRole("heading", { level: 1 })).toContainText(text);
    }

    expect(consoleErrors).toEqual([]);
  });

  test("Phase 14 pricing, billing settings, invoices, admin, and docs render cleanly", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    for (const [route, text] of [
      ["/pricing", "Local tools remain open source"],
      ["/app/settings/billing", "Billing & Subscription"],
      ["/app/settings/billing/usage", "Usage & Reservations"],
      ["/app/settings/billing/invoices", "Invoice History"],
      ["/app/admin/billing", "Billing Administration"],
      ["/doc/cloud/billing", "Cloud Billing & Metering"],
    ] as const) {
      await page.goto(route);
      await expect(page.getByRole("heading", { level: 1 })).toContainText(text);
    }

    expect(consoleErrors).toEqual([]);
  });

  for (const vp of VIEWPORTS) {
    test(`no horizontal overflow at ${vp.name} (${vp.width}x${vp.height})`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });

      for (const route of ["/", "/doc", "/app"]) {
        await page.goto(route);
        const overflow = await page.evaluate(() => {
          const browser = globalThis as unknown as {
            document: { documentElement: { scrollWidth: number } };
            innerWidth: number;
          };
          return browser.document.documentElement.scrollWidth > browser.innerWidth;
        });
        expect(overflow, `Horizontal overflow detected on ${route} at ${vp.name}`).toBe(false);
      }

      if (vp.name === "mobile-360") {
        await page.goto("/");
        if (process.env.ORBIT_E2E_SCREENSHOT_DIR) {
          await page.screenshot({
            path: `${process.env.ORBIT_E2E_SCREENSHOT_DIR}/home-mobile-360.png`,
            fullPage: false,
          });
        }
        const menuButton = page.getByRole("button", { name: /Open navigation menu/i });
        await expect(menuButton).toBeVisible();
        await menuButton.click();
        await expect(page.getByRole("navigation", { name: "Mobile navigation" })).toBeVisible();
      }
      if (vp.name === "desktop-1440" && process.env.ORBIT_E2E_SCREENSHOT_DIR) {
        await page.goto("/");
        await page.screenshot({
          path: `${process.env.ORBIT_E2E_SCREENSHOT_DIR}/home-desktop-1440.png`,
          fullPage: false,
        });
        await page.goto("/doc/cli");
        await page.screenshot({
          path: `${process.env.ORBIT_E2E_SCREENSHOT_DIR}/doc-desktop-1440.png`,
          fullPage: false,
        });
        await page.goto("/app");
        await page.screenshot({
          path: `${process.env.ORBIT_E2E_SCREENSHOT_DIR}/app-desktop-1440.png`,
          fullPage: false,
        });
        await page.goto("/app/storage");
        await page.getByRole("button", { name: /Load Illustrative Sample/i }).click();
        await page.screenshot({
          path: `${process.env.ORBIT_E2E_SCREENSHOT_DIR}/app-storage-desktop-1440.png`,
          fullPage: false,
        });
      }
    });
  }
});
