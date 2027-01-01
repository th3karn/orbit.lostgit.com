import { expect, test } from "@playwright/test";

const QA_VIEWPORTS = [
  { name: "xs-320", width: 320, height: 568 },
  { name: "mobile-360", width: 360, height: 800 },
  { name: "mobile-390", width: 390, height: 844 },
  { name: "mobile-412", width: 412, height: 915 },
  { name: "tablet-768", width: 768, height: 1024 },
  { name: "laptop-1024", width: 1024, height: 768 },
  { name: "hd-1280", width: 1280, height: 720 },
  { name: "laptop-1366", width: 1366, height: 768 },
  { name: "desktop-1440", width: 1440, height: 900 },
  { name: "fhd-1920", width: 1920, height: 1080 },
  { name: "qhd-2560", width: 2560, height: 1440 },
] as const;

test.describe("Orbit QA Audit — Auth Errors, Accessibility, SEO & Responsive", () => {
  test("auth error page sanitizes URL hash fragments and strips sensitive parameters", async ({
    page,
  }) => {
    await page.goto(
      "/auth/error?reason=missing_code&code=secret_leak#error=server_error&error_code=unexpected_failure&error_description=Error+getting+user+profile+from+external+provider&sb=",
    );
    await expect(page.getByText(/verified email address/i)).toBeVisible();
    await expect(page.getByText(/unexpected_failure/i)).toHaveCount(0);
    await expect(page.getByText(/secret_leak/i)).toHaveCount(0);
    await expect(page.locator("body")).not.toContainText(
      "Error getting user profile from external provider",
    );
    await expect.poll(() => page.url()).not.toContain("#");
    await expect.poll(() => page.url()).not.toContain("secret_leak");
    await expect.poll(() => page.url()).toContain("reason=provider_profile_failed");
  });

  test("core dashboard routes render safely when signed out with zero console errors", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    for (const [route, heading] of [
      ["/app", "Dashboard Overview"],
      ["/app/projects", "Projects"],
      ["/app/organizations", "Organizations"],
      ["/app/teams", "Teams"],
      ["/app/notifications", "Notifications"],
      ["/app/activity", "Activity"],
      ["/app/profile", "Profile"],
      ["/app/settings", "Settings"],
      ["/app/settings/tokens", "Personal Access Tokens"],
      ["/app/settings/devices", "Linked Devices"],
      ["/app/github", "GitHub Integration"],
    ] as const) {
      await page.goto(route);
      await expect(page.getByRole("heading", { level: 1 })).toContainText(heading);
    }

    expect(consoleErrors).toEqual([]);
  });

  test("accessibility baseline checks pass on primary routes", async ({ page }) => {
    for (const route of ["/", "/doc", "/login", "/app", "/app/storage", "/app/organizations"]) {
      await page.goto(route);
      const report = await page.evaluate(() => {
        const htmlLang = document.documentElement.getAttribute("lang") ?? "";
        const h1Count = document.querySelectorAll("h1").length;
        const imgsMissingAlt = [...document.querySelectorAll("img")].filter(
          (img) => !img.hasAttribute("alt"),
        ).length;
        const unnamedButtons = [...document.querySelectorAll("button")].filter((btn) => {
          const text = (btn.textContent ?? "").trim();
          const aria = (btn.getAttribute("aria-label") ?? "").trim();
          const title = (btn.getAttribute("title") ?? "").trim();
          return !text && !aria && !title;
        }).length;
        return { htmlLang, h1Count, imgsMissingAlt, unnamedButtons };
      });
      expect(report.htmlLang, `Missing <html lang> on ${route}`).not.toBe("");
      expect(report.h1Count, `Expected single <h1> on ${route}`).toBe(1);
      expect(report.imgsMissingAlt, `Images missing alt on ${route}`).toBe(0);
      expect(report.unnamedButtons, `Unnamed buttons on ${route}`).toBe(0);
    }
  });

  for (const vp of QA_VIEWPORTS) {
    test(`no horizontal overflow at ${vp.name} (${vp.width}x${vp.height})`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      for (const route of ["/", "/login", "/app", "/app/organizations"]) {
        await page.goto(route);
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth > window.innerWidth,
        );
        expect(overflow, `Overflow on ${route} at ${vp.name} (${vp.width}x${vp.height})`).toBe(
          false,
        );
      }
    });
  }

  test("public pages expose unique titles, descriptions, and exclude private dashboards from sitemap", async ({
    page,
    request,
  }) => {
    const titles = new Set<string>();
    for (const route of ["/", "/features", "/cli", "/desktop", "/pricing", "/security"]) {
      await page.goto(route);
      const meta = await page.evaluate(() => ({
        title: document.title.trim(),
        description:
          document.querySelector('meta[name="description"]')?.getAttribute("content")?.trim() ?? "",
      }));
      expect(meta.title, `Missing title on ${route}`).not.toBe("");
      expect(titles.has(meta.title), `Duplicate title on ${route}: ${meta.title}`).toBe(false);
      titles.add(meta.title);
      expect(meta.description, `Missing meta description on ${route}`).not.toBe("");
    }

    const sitemap = await (await request.get("/sitemap.xml")).text();
    expect(sitemap).not.toContain("/app/profile");
    expect(sitemap).not.toContain("/app/organizations");
    expect(sitemap).not.toContain("/app/settings");
  });
});
