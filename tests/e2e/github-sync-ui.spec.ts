import { expect, test } from "@playwright/test";

test.describe("GitHub sync dashboard UI states (unauthenticated/banner verification)", () => {
  const cases = [
    {
      name: "verified + SYNC_COMPLETED banner",
      query:
        "status=verified&sync_status=SYNC_COMPLETED&discovered=12&persisted=12&failed=0&request_id=req-ok-1",
      expected: "Installation verified & repositories synchronized",
    },
    {
      name: "verified + SYNC_PARTIAL banner",
      query:
        "status=verified&sync_status=SYNC_PARTIAL&discovered=500&persisted=498&failed=2&incomplete=1&retry_queued=1&request_id=req-part-1",
      expected: "Installation verified — repository sync partially completed",
    },
    {
      name: "verified + SYNC_FAILED banner",
      query:
        "status=verified&sync_status=SYNC_FAILED&discovered=0&persisted=0&failed=0&incomplete=1&retry_queued=1&request_id=req-fail-1",
      expected: "Installation verified — repository synchronization failed",
    },
    {
      name: "verified + RATE_LIMITED banner",
      query: "status=verified&sync_status=RATE_LIMITED&retry_queued=1&request_id=req-rl-1",
      expected: "Installation verified — GitHub rate limit reached",
    },
    {
      name: "verified + REAUTHORIZATION_REQUIRED banner",
      query: "status=verified&sync_status=REAUTHORIZATION_REQUIRED&request_id=req-reauth-1",
      expected: "Installation verified — reauthorization required",
    },
    {
      name: "organization approval_pending banner",
      query: "status=approval_pending",
      expected: "Organization approval pending",
    },
    {
      name: "invalid_state banner",
      query: "status=invalid_state",
      expected: "Invalid authorization state",
    },
  ];

  for (const tc of cases) {
    test(`renders ${tc.name} with zero console errors or leaked internals`, async ({ page }) => {
      const consoleErrors: string[] = [];
      page.on("console", (msg) => {
        if (msg.type() === "error") consoleErrors.push(msg.text());
      });

      await page.goto(`/app/github/installations?${tc.query}`, { waitUntil: "networkidle" });
      await expect(page.getByText(tc.expected)).toBeVisible();
      const body = await page.locator("body").innerText();
      expect(body).not.toMatch(/gh[pousr]_[A-Za-z0-9_]+|sb_secret_|SQL ERROR/i);
      expect(consoleErrors).toEqual([]);
    });
  }

  test("renders /app/github/repositories and /app/github cleanly across mobile and desktop", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/app/github/installations?status=verified&sync_status=SYNC_FAILED", {
      waitUntil: "networkidle",
    });
    await expect(
      page.getByText("Installation verified — repository synchronization failed"),
    ).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    expect(overflow).toBe(false);

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/app/github/repositories", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { name: "Repository Explorer" })).toBeVisible();

    await page.goto("/app/github/connect", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { name: "Connect GitHub" })).toBeVisible();

    expect(consoleErrors).toEqual([]);
  });
});
