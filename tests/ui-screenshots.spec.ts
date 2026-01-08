import { test, expect, Page } from "@playwright/test";

test.setTimeout(180000); // 3 minutes timeout

// Helper function to login as Chapter Admin
async function loginAsChapterAdmin(page: Page) {
  await page.goto("/login");
  await page.fill("#email", "kronos@bni-tlr.com");
  await page.fill("#password", "Kronos@123");
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/traffic-lights/, { timeout: 15000 });
}

// Helper function to login as Super Admin
async function loginAsSuperAdmin(page: Page) {
  await page.goto("/login");
  await page.fill("#email", "admin@bni-tlr.com");
  await page.fill("#password", "Admin@123");
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/traffic-lights/, { timeout: 15000 });
}

test.describe("UI Screenshots - Chapter Admin View", () => {
  test("Capture all Chapter Admin pages", async ({ page }) => {
    await loginAsChapterAdmin(page);

    // 1. Login page (before login)
    await page.goto("/login");
    await page.waitForLoadState("networkidle");
    await page.screenshot({
      path: "test-results/ui-review/01-login-page.png",
      fullPage: true,
    });

    // Re-login
    await loginAsChapterAdmin(page);

    // 2. Traffic Lights - Default view
    await page.goto("/traffic-lights");
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(2000);
    await page.screenshot({
      path: "test-results/ui-review/02-traffic-lights-default.png",
      fullPage: true,
    });

    // 3. Traffic Lights - With date range (Jul-Dec 2025)
    await page.goto("/traffic-lights?startMonth=2025-07&endMonth=2025-12");
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(2000);
    await page.screenshot({
      path: "test-results/ui-review/03-traffic-lights-with-data.png",
      fullPage: true,
    });

    // 4. Evolution page
    await page.goto("/evolution");
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(2000);
    await page.screenshot({
      path: "test-results/ui-review/04-evolution-page.png",
      fullPage: true,
    });

    // 5. Summary page
    await page.goto("/summary");
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(2000);
    await page.screenshot({
      path: "test-results/ui-review/05-summary-page.png",
      fullPage: true,
    });

    // 6. Scoring System page
    await page.goto("/scoring-system");
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(2000);
    await page.screenshot({
      path: "test-results/ui-review/06-scoring-system.png",
      fullPage: true,
    });

    // 7. Upload Data page
    await page.goto("/upload");
    await page.waitForLoadState("domcontentloaded");
    await page.waitForTimeout(2000);
    await page.screenshot({
      path: "test-results/ui-review/07-upload-data.png",
      fullPage: true,
    });

    // 8. Data Entry page
    await page.goto("/data-entry");
    await page.waitForLoadState("domcontentloaded");
    await page.waitForTimeout(2000);
    await page.screenshot({
      path: "test-results/ui-review/08-data-entry.png",
      fullPage: true,
    });

    // 9. Members page
    await page.goto("/members");
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(2000);
    await page.screenshot({
      path: "test-results/ui-review/09-members-list.png",
      fullPage: true,
    });

    // 10. Settings page
    await page.goto("/settings");
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(1000);
    await page.screenshot({
      path: "test-results/ui-review/10-settings.png",
      fullPage: true,
    });
  });
});

test.describe("UI Screenshots - Super Admin View", () => {
  test("Capture Super Admin specific pages", async ({ page }) => {
    await loginAsSuperAdmin(page);

    // 11. Traffic Lights with chapter selector
    await page.goto("/traffic-lights");
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(2000);
    await page.screenshot({
      path: "test-results/ui-review/11-superadmin-traffic-lights.png",
      fullPage: true,
    });

    // 12. Members page - Super Admin view
    await page.goto("/members");
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(2000);
    await page.screenshot({
      path: "test-results/ui-review/12-superadmin-members.png",
      fullPage: true,
    });

    // 13. Settings page - Super Admin view
    await page.goto("/settings");
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(1000);
    await page.screenshot({
      path: "test-results/ui-review/13-superadmin-settings.png",
      fullPage: true,
    });

    // 14. Check if there's a chapters management page
    await page.goto("/chapters");
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(1000);
    await page.screenshot({
      path: "test-results/ui-review/14-chapters-management.png",
      fullPage: true,
    });

    // 15. Check admin page
    await page.goto("/admin");
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(1000);
    await page.screenshot({
      path: "test-results/ui-review/15-admin-page.png",
      fullPage: true,
    });
  });
});
